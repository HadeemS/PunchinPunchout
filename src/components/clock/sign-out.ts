/**
 * Signs out with a full page load. Unlike a server action, this can't leave the
 * screen stuck if the request fails, and it clears the last person's data.
 */
export function signOutNow(): void {
  window.location.assign("/login?expired=1");
}
