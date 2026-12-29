import { get, loadMonths, ApiError } from "./api";
import {
  chartData,
  eligibleYears,
  type Category,
  type Group,
  type Month,
  type Plan,
} from "./data";
import { ACCOUNT_KEY, browserStorage, notifyTabs } from "./browser-storage";
import { MonthCache, pruneMonths, type CachedMonth } from "./month-cache";
import { fingerprint, planScope, TabCache } from "./session-cache";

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
function hasRevision(plan: Plan) {
  return !!plan.last_modified_on &&
    Number.isFinite(Date.parse(plan.last_modified_on));
}
function monthOwner(account: string, plan: Plan) {
  return hasRevision(plan)
    ? fingerprint(JSON.stringify([account, plan.id, plan.last_modified_on]))
    : "";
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
    if (!saved) this.cache.clear("plan.");
    if (Array.isArray(saved?.plans)) {
      const accessible = new Set(result.plans.map((p) => p.id));
      for (const plan of saved.plans) {
        if (validPlan(plan) && !accessible.has(plan.id))
          this.cache.clear(planScope(plan.id));
      }
    }
    // On a fresh login we verify the account during the first plan setup.
    // Subsequent catalog checks can invalidate any changed or revoked plan.
    const account = this.cache.read<string>("account");
    if (!result.plans.some(hasRevision)) pruneMonths(new Set());
    else if (account) await this.syncMonths(result.plans, account, signal, false);
    this.cache.write("catalog", result);
    return result;
  }

  selectedPlan(): string | undefined {
    return this.cache.read<string>("selectedPlan") ?? undefined;
  }

  private async syncMonths(
    plans: Plan[],
    account: string,
    signal: AbortSignal,
    renew: boolean,
  ) {
    const [owners, login] = await Promise.all([
      Promise.all(plans.filter(hasRevision).map((p) => monthOwner(account, p))),
      renew ? fingerprint(account) : null,
    ]);
    this.assertActive(signal);
    pruneMonths(new Set(owners), renew);
    if (login) notifyTabs(ACCOUNT_KEY, login);
  }

  private async verifyAccount(plans: Plan[], signal: AbortSignal) {
    if (!browserStorage() || !plans.some(hasRevision)) return null;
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
    return account;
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
    const scope = planScope(planId);
    let saved = this.cache.read<PlanCache>(scope + "meta");
    if (!validPlanCache(saved) || saved.plan.id !== planId) {
      this.cache.clear(scope);
      saved = null;
    }
    const check = refresh || (!!saved && saved.calendar !== calendar);
    const catalog = await this.catalog(signal, check);
    const latest = catalog.plans.find((p) => p.id === planId);
    if (!latest) {
      this.cache.clear(scope);
      throw new Error(
        "This YNAB plan is no longer accessible. Choose another plan or reconnect.",
      );
    }
    // Never infer unchanged categories from equal monthly totals: recategorizing
    // spending can leave those totals identical. An unknown revision is a miss.
    if (
      saved &&
      ((!hasRevision(latest) && (check || this.selectedPlan() !== planId)) ||
        saved.plan.last_modified_on !== latest.last_modified_on)
    ) {
      this.cache.clear(scope + "meta");
      this.cache.clear(scope + "month.");
      saved = null;
    }
    if (!saved || saved.calendar !== calendar) {
      const [categories, index, settings, account] = await Promise.all([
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
        this.verifyAccount(catalog.plans, signal),
      ]);
      const owner = account ? await monthOwner(account, latest) : "";
      this.assertActive(signal);
      // Only a new authorization renews history. A failed setup must leave
      // the login eligible for renewal when the user retries.
      if (account && !this.cache.read("account")) {
        await this.syncMonths(catalog.plans, account, signal, true);
        this.cache.write("account", account);
      }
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
      this.cache.write(scope + "meta", saved);
    } else if (check) {
      saved = { ...saved, checkedAt: now.getTime() };
      this.cache.write(scope + "meta", saved);
    }
    this.cache.write("selectedPlan", planId);
    const available = saved.monthIds.filter((id) => id <= calendar);
    const years = eligibleYears(available, now);
    if (!years.length)
      throw new Error(
        "This plan has no complete calendar years yet. The current year becomes available in December.",
      );
    const required = available.filter((id) =>
      years.includes(Number(id.slice(0, 4))),
    );
    const summaries = new MonthCache(this.cache, planId, saved.monthOwner, now);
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
        // Keep category metadata once per plan rather than repeating it in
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
