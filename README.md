# Steam Discord Presence

Shows your current Steam Game Idler session on your Discord profile.

## What's included

- Shows the current game from your SGI idling queue.
- Rotates between games when multiple games are idling.
- Displays session details and the total game count.
- Supports custom activity type and status text.
- Uses Steam game artwork in Discord Rich Presence.
- Handles an empty idling queue without a UI error.
- Validates the Discord Application ID and reports setup problems.
- Coordinates background presence updates to avoid overlapping requests.
- Retries presence updates after SGI settings, idling, and Discord connection events.
- Cleans up background intervals when the plugin stops.

## Requirements

- Steam Game Idler 6.7.2 or newer.
- Discord desktop app running on the same computer.
- Steam signed in through Steam Game Idler.

Add your Discord Application ID in the plugin settings, then enable **Discord Rich Presence**. Create an application in the Discord Developer Portal and copy its Application ID from **General Information**.

## Permissions

- `discord-status`: updates and clears your Discord Rich Presence.
- `steam:Player`: reads your Steam player and idling session information.

The plugin uses Steam game artwork from Steam's CDN for the Discord activity image.

## Changelog

### 1.0.1

- Fixed the empty-queue UI error caused by a reference to a removed element.
- Added Discord Application ID validation and clearer setup feedback.
- Improved handling of Steam idling-state read errors.
- Prevented overlapping background presence updates.
- Improved Discord connection state handling.
- Added cleanup for background intervals when the plugin stops.
- Made dashboard refreshes safe against overlapping requests.
