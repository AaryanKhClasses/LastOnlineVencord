# LastOnline
Shows when tracked Discord users were last seen online in your DM list.

## What it does
- Tracks presence changes for a limited set of users (not everyone).
- Stores the last time a tracked user was observed as `online`, `idle`, or `dnd`.
- When a tracked user is offline, shows `Last online ...` under their name in the Direct Messages list.

## Display format
The relative time is formatted to stay compact:
- under 1 minute: `Just now`
- minutes: `7m ago`
- hours: `2h ago` / `2h 35m ago`
- days: `1d 4h ago`
- 30+ days: local date

## Settings
- **Tracking mode**: `Selected users only`, `Top DMs` (default), or `All DMs`
- **Tracked user IDs**: comma/newline separated user IDs (used in `Selected users only` mode)
- **Top DM count**: number of top DM users to track (default `10`)
- **Show last online text in the DM list**: enable/disable the label
- **Only show while offline**: hide the label when the user is currently online/idle/dnd

## Notes
- This plugin only knows about presence changes observed while it is enabled.
- Last-seen timestamps are persisted locally with Vencord's DataStore.
- The indicator is currently shown in the DM list (1:1 DMs).

## Author
The project is created and maintained by [@AaryanKhClasses](https://github.com/AaryanKhClasses). Contributions are welcome! Please open an issue or submit a pull request if you have suggestions or improvements.
