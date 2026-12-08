// Big Preview — a dockable After Effects panel that shows whatever footage is
// selected in the Project panel, as big as the panel is. Arrow through a bin
// and the preview follows. Images, video, PSD, PDF, AI — anything macOS
// Quick Look can thumbnail.
//
// Read-only: it never changes the project. Preview PNGs go to the system temp
// folder (cleared each time the panel opens).
//
// Needs: Settings > Scripting & Expressions > "Allow Scripts to Write Files
// and Access Network" turned on, and big-preview-make.sh sitting next to this
// file.
//
// Install: copy BOTH files into
//   ~/Library/Preferences/Adobe/After Effects/<version>/Scripts/ScriptUI Panels/
// then restart AE and open it from the Window menu ("Big Preview.jsx").
//
// v3 (7 Dec 2026): After Effects never waits on preview making any more —
// it runs in the background (big-preview-make.sh) and the panel just checks
// for the finished file. Pauses while rendering, stops polling if the panel
// is closed, slower poll, cache cleared on open.

(function (thisObj) {
    var G = $.global;

    // Stop any previous copy of the panel from still polling.
    if (G.BigPreview && G.BigPreview.taskId) {
        try { app.cancelTask(G.BigPreview.taskId); } catch (e) {}
    }

    var POLL_MS = 400;            // how often to check the selection
    var GIVE_UP_MS = 45000;       // stop waiting for a preview after this

    var here = new File($.fileName).parent;
    var HELPER = new File(here.fsName + "/big-preview-make.sh");

    var cacheRoot = new Folder(Folder.temp.fsName + "/AE_BigPreview");
    // Clear old previews (in the background) and start fresh.
    if (cacheRoot.exists) {
        var old = Folder.temp.fsName + "/AE_BigPreview_old_" + new Date().getTime();
        cacheRoot.rename(old.split("/").pop());
        system.callSystem("/bin/rm -rf " + q(old) + " >/dev/null 2>&1 &");
        cacheRoot = new Folder(Folder.temp.fsName + "/AE_BigPreview");
    }
    cacheRoot.create();

    var state = {
        taskId: null,
        lastKey: null,
        pending: null,      // { out: File, failed: File, info, filePath, started }
        shownPath: null,
        filePath: null,
        closed: false,
        isVideo: false,
        status: ""
    };
    G.BigPreview = state;

    // ---------- UI ----------
    var win = (thisObj instanceof Panel)
        ? thisObj
        : new Window("palette", "Big Preview", undefined, { resizeable: true });
    state.win = win;

    win.orientation = "column";
    win.alignChildren = ["fill", "fill"];
    win.margins = 4;
    win.spacing = 4;

    var holder = win.add("group");
    holder.alignment = ["fill", "fill"];
    holder.orientation = "stack";
    holder.alignChildren = ["center", "center"];
    holder.minimumSize = [200, 150];
    holder.preferredSize = [640, 400];

    var pic = holder.add("image", undefined, undefined);
    pic.size = [1, 1];
    var msg = holder.add("statictext", undefined, "Select footage in the Project panel");
    msg.characters = 40;
    msg.justify = "center";

    var bottom = win.add("group");
    bottom.alignment = ["fill", "bottom"];
    bottom.orientation = "row";
    var infoText = bottom.add("statictext", undefined, "", { truncate: "middle" });
    infoText.alignment = ["fill", "center"];
    var fsBtn = bottom.add("button", undefined, "Full Screen");
    fsBtn.alignment = ["right", "center"];
    fsBtn.helpTip = "Open the selected file in Preview (stills) or QuickTime Player (video).";

    fsBtn.onClick = function () {
        if (!state.filePath) return;
        var appName = state.isVideo ? "QuickTime Player" : "Preview";
        system.callSystem("(/usr/bin/open -a " + q(appName) + " " + q(state.filePath) +
            " || /usr/bin/open " + q(state.filePath) + ") >/dev/null 2>&1 &");
    };

    win.onResizing = win.onResize = function () { this.layout.resize(); };

    if (!HELPER.exists) {
        msg.text = "Missing big-preview-make.sh next to Big Preview.jsx";
    }

    // ---------- helpers ----------
    function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }

    function fmtTime(t) {
        if (!(t > 0)) return "";
        var m = Math.floor(t / 60), s = t - m * 60;
        return m + ":" + (s < 10 ? "0" : "") + s.toFixed(2);
    }

    function showMessage(text, info, filePath) {
        state.pending = null;
        if (state.shownPath !== null) {
            pic.image = undefined;
            pic.size = [1, 1];
            state.shownPath = null;
        }
        msg.text = text;
        msg.visible = true;
        infoText.text = info || "";
        state.filePath = filePath || null;
        state.status = text;
        holder.layout.layout(true);
    }

    function showPicture(fileObj, info, filePath) {
        state.pending = null;
        if (state.shownPath !== fileObj.fsName) {
            var img = ScriptUI.newImage(fileObj.fsName);
            pic.image = img;
            try { pic.size = [img.size[0], img.size[1]]; } catch (e) {}
            state.shownPath = fileObj.fsName;
        }
        msg.text = "";
        msg.visible = false;
        infoText.text = info || "";
        state.filePath = filePath;
        state.status = "showing " + fileObj.fsName;
        holder.layout.layout(true);
    }

    function stopPolling() {
        if (state.taskId !== null) { try { app.cancelTask(state.taskId); } catch (e) {} }
        state.taskId = null;
    }

    // ---------- the poll (kept cheap: no waiting on anything) ----------
    state.tick = function () {
        try {
            // Panel closed? Never touch its (now gone) window again.
            if (state.closed) { stopPolling(); return; }
            if (!app.project) return;
            try { if (app.project.renderQueue.rendering) return; } catch (eR) {}

            // A preview being made in the background — is it done?
            if (state.pending) {
                var p = state.pending;
                if (p.out.exists) { showPicture(p.out, p.info, p.filePath); }
                else if (p.failed.exists) { showMessage("No preview for this file", p.info, p.filePath); }
                else if (new Date().getTime() - p.started > GIVE_UP_MS) { showMessage("Preview timed out (file still downloading?)", p.info, p.filePath); }
            }

            var sel = app.project.selection;
            var item = (sel && sel.length) ? sel[0] : null;
            var boxW = Math.max(50, holder.size[0] - 4), boxH = Math.max(50, holder.size[1] - 4);
            // Round the box so small resizes don't make new previews.
            boxW = Math.floor(boxW / 20) * 20; boxH = Math.floor(boxH / 20) * 20;
            var fullKey = (item ? item.id : "none") + "@" + boxW + "x" + boxH;
            if (fullKey === state.lastKey) return;
            state.lastKey = fullKey;

            if (!item) { showMessage("Select footage in the Project panel", ""); return; }

            var dims = (item.width && item.height) ? item.width + "×" + item.height : "";
            var dur = "";
            try {
                if (item.duration > 0 && item.frameRate && !item.mainSource.isStill)
                    dur = "  " + fmtTime(item.duration) + " @ " + (Math.round(item.frameRate * 100) / 100) + "fps";
            } catch (e1) {}
            var info = item.name + (dims ? "   " + dims : "") + dur;

            // (instanceof can misreport in AE — check for a property only that type has)
            var isComp = false, isFootage = false;
            try { isComp = item.layers !== undefined; } catch (e) {}
            try { isFootage = !isComp && item.mainSource !== undefined; } catch (e) {}
            if (!isFootage) { showMessage(isComp ? "Composition — no preview" : "Folder", info); return; }

            var file = null;
            try { file = item.file; } catch (e0) {}
            if (!file) {
                var isSolid = false;
                try { isSolid = !!item.mainSource.color; } catch (e) {}
                showMessage(isSolid ? "Solid" : "No file", info);
                return;
            }
            if (!file.exists) { showMessage("Missing file", info); return; }
            if (!HELPER.exists) { showMessage("Missing big-preview-make.sh next to Big Preview.jsx", info, file.fsName); return; }

            state.isVideo = false;
            try { state.isVideo = !item.mainSource.isStill && item.hasVideo; } catch (e2) {}

            var dirPath = cacheRoot.fsName + "/" + item.id;
            var out = new File(dirPath + "/fit_" + boxW + "x" + boxH + ".png");
            if (out.exists) { showPicture(out, info, file.fsName); return; }

            // Start making it in the background; keep the old picture up meanwhile.
            infoText.text = info + "   (loading…)";
            state.filePath = file.fsName;
            state.pending = {
                out: out,
                failed: new File(dirPath + "/failed"),
                info: info,
                filePath: file.fsName,
                started: new Date().getTime()
            };
            system.callSystem("/bin/sh " + q(HELPER.fsName) + " " + q(file.fsName) + " " +
                q(dirPath) + " " + boxW + " " + boxH + " >/dev/null 2>&1 &");
        } catch (err) {
            state.status = "error: " + err.toString() + " (line " + err.line + ")";
            try { infoText.text = "Big Preview error: " + err.toString(); } catch (e3) {}
        }
    };

    // Closing the panel (docked or floating) stops the poll straight away.
    // v3.1: v3 checked the window from the poll and got "Object is invalid"
    // once the window was gone.
    win.onClose = function () { state.closed = true; stopPolling(); };

    if (win instanceof Window) {
        win.center();
        win.show();
    } else {
        win.layout.layout(true);
        win.layout.resize();
    }

    state.taskId = app.scheduleTask("$.global.BigPreview.tick()", POLL_MS, true);
    state.tick();
})(this);
