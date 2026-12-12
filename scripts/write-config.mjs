import { writeFileSync, existsSync } from "node:fs";
if (process.env.YNAB_CLIENT_ID)
  writeFileSync(
    "public/config.json",
    JSON.stringify({ clientId: process.env.YNAB_CLIENT_ID }),
  );
else if (!existsSync("public/config.json"))
  writeFileSync("public/config.json", JSON.stringify({ clientId: "" }));
