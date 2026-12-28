import { get, loadMonths, ApiError } from "./api";
import {
  chartData,
  eligibleYears,
  type Category,
  type Group,
  type Month,
  type Plan,
} from "./data";
import { browserStorage } from "./browser-storage";
import { MonthCache, pruneMonths, type CachedMonth } from "./month-cache";
import { fingerprint, TabCache } from "./session-cache";

type Catalog = { plans: Plan[]; defaultPlanId: string };
export type YearProgress = { year: number; months: boolean[] };
type PlanCache = {
  plan: Plan;
  groups: Group[];
  monthIds: string[];
  calendar: string;
  checkedAt: number;
  monthOwner: string;
};
const calendarMonth = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
const planSummary = (p: Plan): Plan => ({
  id: p.id,
  name: p.name,
  first_month: p.first_month,
  last_month: p.last_month,
  last_modified_on: p.last_modified_on,
  currency_format: p.currency_format && {
    iso_code: p.currency_format.iso_code,
    decimal_digits: p.currency_format.decimal_digits,
  },
});
const categorySummary = (c: Category): Category => ({
  id: c.id,
  name: c.name,
  activity: c.activity,
  category_group_id: c.category_group_id,
  category_group_name: c.category_group_name,
  hidden: c.hidden,
  internal: c.internal,
  deleted: c.deleted,
});

function validPlan(p: Plan) {
  return (
    p &&
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.first_month === "string" &&
    typeof p.last_month === "string"
  );
}
function validCategory(c: Category) {
  return (
    c &&
    typeof c.id === "string" &&
    typeof c.name === "string" &&
    typeof c.category_group_id === "string" &&
    Number.isSafeInteger(c.activity)
  );
}
function validPlanCache(value: PlanCache | null): value is PlanCache {
  return (
    !!value &&
    validPlan(value.plan) &&
    typeof value.monthOwner === "string" &&
    typeof value.calendar === "string" &&
    Number.isFinite(value.checkedAt) &&
    Array.isArray(value.monthIds) &&
    value.monthIds.every(
      (id) => typeof id === "string" && /^\d{4}-\d{2}-01$/.test(id),
    ) &&
    Array.isArray(value.groups) &&
    value.groups.every(
      (g) =>
        g &&
        typeof g.name === "string" &&
        Array.isArray(g.categories) &&
        g.categories.every(validCategory),
    )
  );
}

export class YnabSession {
  constructor(
    private token: string,
    readonly cache: TabCache,
  ) {}

  private assertActive(signal: AbortSignal) {
    signal.throwIfAborted();
    if (this.cache.expired) {
      this.cache.clear();
      throw new ApiError(401);
    }
  }

  private async request<T>(path: string, signal: AbortSignal): Promise<T> {
    this.assertActive(signal);
    const retryAt = this.cache.read<number>("retryAt");
    if (typeof retryAt === "number" && retryAt > Date.now())
      throw new ApiError(429, retryAt);
    try {
      const result = await get<T>(path, this.token, signal);
      this.assertActive(signal);
      return result;
    } catch (error) {
      if (!signal.aborted && error instanceof ApiError && error.status === 429)
        this.cache.write("retryAt", error.retryAt);
      throw error;
    }
  }

  async catalog(signal: AbortSignal, refresh = false): Promise<Catalog> {
    this.assertActive(signal);
    const saved = this.cache.read<Catalog>("catalog");
    if (
      !refresh &&
      saved &&
      Array.isArray(saved.plans) &&
      saved.plans.every(validPlan)
    )
      return saved;
    const response = await this.request<{ plans: Plan[]; default_plan?: Plan }>(
      "/plans",
      signal,
    );
    const result = {
      plans: response.plans.map(planSummary),
      defaultPlanId: response.default_plan?.id || response.plans[0]?.id || "",
    };
    this.cache.write("catalog", result);
    return result;
  }

  selectedPlan(): string | undefined {
    return this.cache.read<PlanCache>("plan.meta")?.plan?.id;
  }

  private async monthOwner(plan: Plan, signal: AbortSignal) {
    // Unknown revisions can be used within this authorization only.
    if (
      !browserStorage() ||
      !plan.last_modified_on ||
      !Number.isFinite(Date.parse(plan.last_modified_on))
    )
      return { owner: "", account: null };
    let account = this.cache.read<string>("account");
    if (typeof account !== "string" || !account) {
      const { user } = await this.request<{ user: { id: string } }>(
        "/user",
        signal,
      );
      if (typeof user?.id !== "string" || !user.id)
        throw new Error("YNAB could not verify your account. Please try again.");
      account = user.id;
    }
    const owner = await fingerprint(
      JSON.stringify([account, plan.id, plan.last_modified_on]),
    );
    return { owner, account };
  }

  async load(
    planId: string,
    signal: AbortSignal,
    progress: (rows: YearProgress[]) => void,
    refresh = false,
    now = new Date(),
  ) {
    this.assertActive(signal);
    const calendar = calendarMonth(now);
    let saved = this.cache.read<PlanCache>("plan.meta");
    if (!validPlanCache(saved) || saved.plan.id !== planId) {
      this.cache.clear("plan.");
      saved = null;
    }
    const check = refresh || (!!saved && saved.calendar !== calendar);
    const catalog = await this.catalog(signal, check);
    const latest = catalog.plans.find((p) => p.id === planId);
    if (!latest) {
      this.cache.clear("plan.");
      pruneMonths("");
      throw new Error(
        "This YNAB plan is no longer accessible. Choose another plan or reconnect.",
      );
    }
    // Never infer unchanged categories from equal monthly totals: recategorizing
    // spending can leave those totals identical. An unknown revision is a miss.
    if (
      check &&
      saved &&
      (!latest.last_modified_on ||
        !Number.isFinite(Date.parse(latest.last_modified_on)) ||
        saved.plan.last_modified_on !== latest.last_modified_on)
    ) {
      this.cache.clear("plan.meta");
      this.cache.clear("plan.month.");
      saved = null;
    }
    let renew = false;
    if (!saved || saved.calendar !== calendar) {
      const [categories, index, settings, { owner, account }] = await Promise.all([
        this.request<{ category_groups: Group[] }>(
          `/plans/${planId}/categories`,
          signal,
        ),
        this.request<{ months: { month: string; deleted: boolean }[] }>(
          `/plans/${planId}/months`,
          signal,
        ),
        latest.currency_format
          ? Promise.resolve(null)
          : this.request<{
              settings: {
                currency_format: NonNullable<Plan["currency_format"]>;
              };
            }>(`/plans/${planId}/settings`, signal),
        this.monthOwner(latest, signal),
      ]);
      this.assertActive(signal);
      // Only a new authorization renews history. A failed setup must leave
      // the login eligible for renewal when the user retries.
      if (account && !this.cache.read("account")) {
        this.cache.write("account", account);
        renew = true;
      }
      pruneMonths(owner);
      saved = {
        monthOwner: owner,
        plan: planSummary({
          ...latest,
          currency_format:
            latest.currency_format || settings?.settings.currency_format,
        }),
        groups: categories.category_groups.map((g) => ({
          id: g.id,
          name: g.name,
          internal: g.internal,
          deleted: g.deleted,
          categories: g.categories.map((c) => ({
            ...categorySummary(c),
            activity: 0,
          })),
        })),
        monthIds: index.months.filter((m) => !m.deleted).map((m) => m.month),
        calendar,
        checkedAt: now.getTime(),
      };
      this.cache.write("plan.meta", saved);
    } else if (check) {
      saved = { ...saved, checkedAt: now.getTime() };
      this.cache.write("plan.meta", saved);
    }
    const available = saved.monthIds.filter((id) => id <= calendar);
    const years = eligibleYears(available, now);
    if (!years.length)
      throw new Error(
        "This plan has no complete calendar years yet. The current year becomes available in December.",
      );
    const required = available.filter((id) =>
      years.includes(Number(id.slice(0, 4))),
    );
    const summaries = new MonthCache(this.cache, saved.monthOwner, now, renew);
    // Rebuild from unexpired entries on every load, including an in-tab retry.
    const months = new Map<string, Month>();
    const known = new Map(
      saved.groups.flatMap((group) =>
        group.categories.map(
          (category) =>
            [
              category.id,
              { ...category, category_group_name: group.name },
            ] as const,
        ),
      ),
    );
    for (const id of required) {
      const cached = summaries.read(id);
      if (
        cached?.month === id &&
        Array.isArray(cached.activity) &&
        cached.activity.every(
          (entry) =>
            Array.isArray(entry) &&
            entry.length === 2 &&
            typeof entry[0] === "string" &&
            known.has(entry[0]) &&
            Number.isSafeInteger(entry[1]),
        ) &&
        Array.isArray(cached.historical) &&
        cached.historical.every(validCategory)
      ) {
        months.set(id, {
          month: id,
          categories: [
            ...cached.activity.map(([categoryId, activity]) => ({
              ...known.get(categoryId)!,
              activity,
              internal: false,
              deleted: false,
            })),
            ...cached.historical,
          ],
        });
      }
    }
    // Keep each mark in calendar order even when requests finish out of order.
    const byYear = years.map((year) => ({
      year,
      ids: required.filter((id) => id.startsWith(year + "-")).sort(),
    }));
    const update = () =>
      progress(
        byYear.map(({ year, ids }) => ({
          year,
          months: ids.map((id) => months.has(id)),
        })),
      );
    update();
    await loadMonths(
      required,
      months,
      async (id) => {
        const response = await this.request<{ month: Month }>(
          `/plans/${planId}/months/${id}`,
          signal,
        );
        const month = {
          month: response.month.month,
          categories: response.month.categories.map(categorySummary),
        };
        if (
          month.month !== id ||
          month.categories.some((c) => !Number.isSafeInteger(c.activity))
        )
          throw new Error(
            "YNAB returned an invalid month summary. Resume to try again.",
          );
        // Keep category metadata once in plan.meta rather than repeating it in
        // every month. Preserve zero entries to distinguish zero from absence.
        const included = month.categories.filter(
          (c) => !c.internal && !c.deleted,
        );
        const cached: CachedMonth = {
          month: id,
          activity: included
            .filter((c) => known.has(c.id))
            .map((c) => [c.id, c.activity]),
          historical: included.filter((c) => !known.has(c.id)),
        };
        summaries.write(cached);
        return month;
      },
      update,
      signal,
    );
    this.assertActive(signal);
    if (required.some((id) => !months.has(id)))
      throw new Error(
        "Some months are missing. Resume loading to complete this view.",
      );
    return {
      data: chartData(
        saved.plan,
        saved.groups,
        required.map((id) => months.get(id)!),
        years,
        now,
      ),
      catalog,
      checkedAt: saved.checkedAt,
      cacheAvailable: this.cache.available,
    };
  }
}
