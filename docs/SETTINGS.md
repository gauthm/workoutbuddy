# Settings

[Documentation home](INDEX.md) · [README](../README.md)

- [Settings, profile, and keeping the screen awake](#settings-profile-and-keeping-the-screen-awake)
- [Rest alerts](#rest-alerts)
- [Save changes](#save-changes)
- [Light theme](#light-theme)
- [Sign out](#sign-out)

## Settings, profile, and keeping the screen awake

Settings groups General, Profile, Session, and Advanced settings. General offers “Prevent
phone from locking,” disabled by default and applied after saving. The screen stays awake during
internal navigation and the lock is requested again when returning to the app.

This requires a compatible browser in a secure context and a visible page; the browser may suspend
it, especially in power-saving mode. Settings indicates incompatible browsers or a suspended lock;
no persistent confirmation text appears while the lock is active. See the [Screen Wake Lock
documentation](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API).

The profile stores first name, sex, and date of birth; training settings belong to each program.

## Rest alerts

In **Settings → Session**, turn **Sound at the end of rest** and **Vibration at the
end of rest** on or off independently, then save. Both are enabled by default.
Vibration requires a device and browser that support it.

## Save changes

After a change, a save bar appears above navigation. **Save** saves the page's changes together;
**Cancel** restores saved values. Failure preserves drafts so you can retry.

## Light theme

The light theme distinguishes sections against a white background, strengthens field outlines, and
keeps text, states, and charts readable. Confirmed set values remain visible on mobile.

## Sign out

On the Authelia deployment, **Settings → Sign out** closes this device's session, including a
remembered session. The section displays only the button. Confirmation lets you preserve a draft
by cancelling. Saved data and the session in progress remain on the server; signing in again
restores access. The button appears only when the proxy provides this integration.
