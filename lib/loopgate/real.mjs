// The environment a round's gh and git hand the real ones (2026-12-14): gh's sign-in where it was before the round's was
// set to an empty folder; `push` lifts the rewrite that sends every push nowhere, for one that was checked.
export function realEnv(push = false) {
  const env = { ...process.env };

  if (env.PEIX_GH_DIR) env.GH_CONFIG_DIR = env.PEIX_GH_DIR;
  else delete env.GH_CONFIG_DIR;
  if (env.PEIX_GH_TOKEN) env.GH_TOKEN = env.PEIX_GH_TOKEN;

  if (push) {
    for (const name of Object.keys(env)) if (/^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)$/.test(name)) delete env[name];
  }

  return env;
}
