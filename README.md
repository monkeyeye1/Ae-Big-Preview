# Ae Big Preview

A dockable After Effects panel that shows whatever footage you've selected in
the Project panel, **as big as the panel**. The Project panel's own thumbnail is
tiny, so arrowing through a bin of images is hard. With Big Preview docked next
to it, the preview follows your selection.

- Works with photos, video (shows a frame), PSD, PDF and AI — anything macOS
  Quick Look can preview.
- **Full Screen** button opens the file in Preview (stills) or QuickTime
  Player (video).
- Read-only: it never changes your project.
- Previews are made in the background, so After Effects doesn't wait on them,
  even for cloud files that still have to download.

**macOS only.** It uses the Mac's built-in Quick Look and `sips` tools.

## Install

1. Download `Big Preview.jsx` **and** `big-preview-make.sh`. You need both.
2. Put them together in your After Effects ScriptUI Panels folder, either:
   - `~/Library/Preferences/Adobe/After Effects/<version>/Scripts/ScriptUI Panels/`
     (just for you, no admin password needed), or
   - `/Applications/Adobe After Effects <year>/Scripts/ScriptUI Panels/`
3. In After Effects, turn on **Settings → Scripting & Expressions → Allow
   Scripts to Write Files and Access Network**.
4. Restart After Effects and open **Window → Big Preview.jsx**. Dock it
   wherever you like.

## Notes

- Comps, solids and folders show a label, not a picture.
- If a file can't be previewed within 45 seconds (for example a cloud file
  that's still downloading), the panel gives up on it and says so.
- Preview images are kept in the system temp folder and cleared each time the
  panel opens.
- Optional: if [ffmpeg](https://ffmpeg.org) is installed via Homebrew
  (`/opt/homebrew/bin/ffmpeg`), it's used as a fallback for video formats
  Quick Look can't read.

## License

MIT — see `LICENSE`.
