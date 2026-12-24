export function inviteLink(code: string): string {
  return `${window.location.origin}/?invite=${code}`;
}
