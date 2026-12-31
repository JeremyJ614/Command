/** Files the Weather Center's nightly data job already publishes for everyone. Read only, straight from GitHub's file server. */
import { getJson } from "./fetch";

type Latest = { sha: string } & Record<string, unknown>;
const ROOT = "https://raw.githubusercontent.com/JeremyJ614/Weather";
export async function sharedUrl(path: string) {
  const l = await getJson<Latest>(`${ROOT}/data/latest.json`, "The nightly data job", 20);
  return `${ROOT}/${l.sha}/${path}`;
}
export const sharedJson = async <T>(path: string, what: string) => getJson<T>(await sharedUrl(path), what, 120);
