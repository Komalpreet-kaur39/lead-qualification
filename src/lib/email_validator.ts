const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254 || trimmed.includes("..")) {
    return false;
  }
  const [local, domain] = trimmed.split("@");
  if (!local || !domain || local.length > 64 || !domain.includes(".")) {
    return false;
  }
  return EMAIL_REGEX.test(trimmed);
}
