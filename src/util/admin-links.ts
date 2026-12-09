import { trimTrailingSlashes } from "./text.ts";

export function adminSessionUrl(publicWebUrl: string, sessionId: string): string {
  const segment = encodeURIComponent(sessionId);
  if (/%2F|%5C/i.test(segment)) return `${trimTrailingSlashes(publicWebUrl)}/settings/history?session=${segment}`;
  return `${trimTrailingSlashes(publicWebUrl)}/settings/history/s/${segment}`;
}

export function adminCronHistoryUrl(publicWebUrl: string, ownerScopeId: string, cronId: string): string {
  const scopeSegment = encodeURIComponent(ownerScopeId);
  const cronQuery = `kind=cron&cron=${encodeURIComponent(cronId)}`;
  if (/%2F|%5C/i.test(scopeSegment)) {
    return `${trimTrailingSlashes(publicWebUrl)}/settings/history?scope=${scopeSegment}&${cronQuery}`;
  }
  return `${trimTrailingSlashes(publicWebUrl)}/settings/history/scopes/${scopeSegment}?${cronQuery}`;
}

export function adminProvidersUrl(publicWebUrl: string): string {
  return `${trimTrailingSlashes(publicWebUrl)}/settings/onboarding`;
}

export function personalSettingsUrl(publicWebUrl: string): string {
  return `${trimTrailingSlashes(publicWebUrl)}/settings`;
}
