import * as vscode from "vscode";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Recording, Limits, Packet } from "./process";

const section = "pythonLearningVisualizer";
const command = section + ".start";
const cfg = (uri?: vscode.Uri) => vscode.workspace.getConfiguration(section, uri);
type PreferenceKey = "language" | "layout";
interface SavedChoice { value: string; previousGlobal: string | null }
let profileState: vscode.Memento;
const sessionChoices = new Map<PreferenceKey, SavedChoice | undefined>();
const preferenceListeners = new Set<() => void>();
let pendingPreference = Promise.resolve();

function preference(key: PreferenceKey, uri: vscode.Uri | undefined, defaultValue: string): string {
    const config = cfg(uri), layers = config.inspect<string>(key);
    const saved = sessionChoices.has(key) ? sessionChoices.get(key) : profileState.get<SavedChoice>("fallback." + key);
    if (saved && layers?.workspaceValue === undefined && layers?.workspaceFolderValue === undefined &&
        saved.previousGlobal === (layers?.globalValue ?? null)) {
        return saved.value;
    }
    return config.get<string>(key, defaultValue);
}
function language(uri?: vscode.Uri) {
    const setting = preference("language", uri, "de");
    if (setting === "auto") { return vscode.env.language.toLowerCase().startsWith("de") ? "de" : "en"; }
    return setting === "en" ? "en" : "de";
}
const local = (de: string, en: string, uri?: vscode.Uri) => language(uri) === "de" ? de : en;

interface PythonAPI {
    environments?: {
        getActiveEnvironmentPath(resource: vscode.Uri): {path: string; id: string};
        resolveEnvironment(env: { path: string; id: string }): Promise<{executable?: {uri?: vscode.Uri}} | undefined>
    };
    settings?: {getExecutionDetails(resource: vscode.Uri): {execCommand?: string[]}};
}

async function executable(file: vscode.Uri): Promise<string> {
    const override = cfg(file).get<string>("interpreter", "").trim();
    if (override) { return override; }
    const installed = vscode.extensions.getExtension<PythonAPI>("ms-python.python");
    if (installed) {
        const api = await installed.activate();
        if (api.environments) {
            const active = api.environments.getActiveEnvironmentPath(file);
            const env = await api.environments.resolveEnvironment(active);
            if (env?.executable?.uri) { return env.executable.uri.fsPath; }
        }
        const legacy = api.settings?.getExecutionDetails(file).execCommand;
        if (legacy?.length === 1) { return legacy[0]; }
        throw new Error(local("Bitte in VS Code einen Python-Interpreter wählen.", "Select a Python interpreter in VS Code.", file));
    }
    return process.platform === "win32" ? "python" : "python3";
}

function limits(file: vscode.Uri): Limits {
    const bounded = (key: string, fallback: number, min: number, max: number) => {
        const n = cfg(file).get<number>(key);
        return Number.isInteger(n) ? Math.min(max, Math.max(min, n!)) : fallback;
    };
    return { maxSeconds:bounded("maxSeconds",30,1,300),
        maxItems:bounded("maxItems",24,2,100), maxSnapshotBytes:bounded("maxSnapshotBytes",98304,4096,524288) };
}

function openVisualizer(ctx: vscode.ExtensionContext, uri: vscode.Uri) {
    const root = vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath || path.dirname(uri.fsPath);
    const media = vscode.Uri.joinPath(ctx.extensionUri, "media");
    const panel = vscode.window.createWebviewPanel(section, path.basename(uri.fsPath) + " · Visualizer",
        cfg(uri).get("panel") === "beside" ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
        { enableScripts: true, localResourceRoots: [media], retainContextWhenHidden: true });
    let lang = language(uri);
    const layout = () => {
        const selected = preference("layout", uri, "code");
        return selected === "split" || selected === "below" ? selected : "code";
    };
    const html = readFileSync(vscode.Uri.joinPath(media, "index.html").fsPath, "utf8");
    const nonce = randomBytes(24).toString("hex");
    panel.iconPath = vscode.Uri.joinPath(media, "icon.svg");
    let run: Recording | undefined, revision = 0, closed = false, started = false, stale = false;
    let queue: Packet[] = [], flushTimer: NodeJS.Timeout | undefined;
    const history: Packet[] = [];
    const sources = new Set<string>();
    let pendingInput = 0;
    const subscriptions: vscode.Disposable[] = [];
    const sourceWatchers: vscode.Disposable[] = [];
    const flush = () => {
        clearTimeout(flushTimer); flushTimer = undefined;
        if (queue.length && !closed) {
            void panel.webview.postMessage({ type:"batch", revision, events:queue });
            queue = [];
        }
    };
    const changed = (file: string) => {
        if (!stale && sources.has(file)) {
            stale = true;
            void panel.webview.postMessage({type:"stale", revision});
        }
    };
    const record = (packet: Packet) => {
        if (packet.type === "source" && typeof packet.file === "string") {
            const file = packet.file;
            const relative = path.relative(root, file);
            if (!relative.startsWith(".." + path.sep) && !path.isAbsolute(relative) && !sources.has(file)) {
                sources.add(file);
                const watch = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), "*"), true, false, false);
                watch.onDidChange(u => changed(u.fsPath));
                watch.onDidDelete(u => changed(u.fsPath));
                sourceWatchers.push(watch);
                if (vscode.workspace.textDocuments.some(d => d.uri.fsPath === file && d.isDirty)) { changed(file); }
            }
        }
        if (packet.type === "input" && typeof packet.id === "number") {
            pendingInput = packet.id;
            if (panel.visible === false) {
                const session = revision, request = pendingInput;
                const action = lang === "de" ? "Zur Eingabe" : "Go to input";
                void vscode.window.showInformationMessage(lang === "de" ? "Python wartet auf deine Eingabe." : "Python is waiting for your input.", action).then(choice => {
                    if (choice === action && !closed && session === revision && request === pendingInput) {
                        panel.reveal();
                        void panel.webview.postMessage({type:"focusInput", revision, id:request});
                    }
                });
            }
        } else if (packet.type === "done" || packet.kind === "answer") {
            pendingInput = 0;
        }
        history.push(packet);
        queue.push(packet);
        if (queue.length >= 48 || packet.type === "input" || packet.type === "done") { flush(); }
        else { flushTimer ??= setTimeout(flush, 22); }
    };
    async function start() {
        if (!vscode.workspace.isTrusted || closed) { return; }
        const id = ++revision;
        pendingInput = 0;
        run?.stop();
        run = undefined; clearTimeout(flushTimer); flushTimer = undefined;
        queue = []; history.length = 0; sources.clear(); stale = false;
        sourceWatchers.splice(0).forEach(w => w.dispose());
        void panel.webview.postMessage({type:"reset", revision, lang, layout:layout(), name:path.basename(uri.fsPath)});
        if (vscode.workspace.textDocuments.some(d => d.uri.fsPath === uri.fsPath && d.isDirty)) {
            record({type:"done",reason:"dirty"}); return;
        }
        try {
            const exe = await executable(uri);
            if (closed || id !== revision) { return; }
            run = new Recording(exe, ctx.asAbsolutePath("python/runner.py"), uri.fsPath, root, limits(uri), event => {
                if (!closed && id === revision) { record(event); }
            });
        } catch (error) {
            if (!closed && id === revision) { record({type:"done",reason:"launch",message:String(error)}); }
        }
    }
    function sendPreferences() {
        lang = language(uri);
        if (!closed) { void panel.webview.postMessage({type:"preferences", revision, lang, layout:layout()}); }
    }
    function savePreference(key: PreferenceKey, choice: string) {
        pendingPreference = pendingPreference.then(async () => {
            const config = cfg(uri);
            const previousGlobal = config.inspect<string>(key)?.globalValue ?? null;
            const storageKey = "fallback." + key;
            let storedInSettings = false;
            try {
                if (previousGlobal !== choice) { await config.update(key, choice, vscode.ConfigurationTarget.Global); }
                storedInSettings = true;
            } catch {
                // VS Code can reject an edit to settings.json, e.g. while it contains invalid JSON.
            }
            const fallback = storedInSettings ? undefined : {value:choice, previousGlobal};
            sessionChoices.set(key, fallback);
            if (fallback || profileState.get(storageKey) !== undefined) {
                try {
                    await profileState.update(storageKey, fallback);
                } catch {
                    if (fallback) {
                        void vscode.window.showInformationMessage(local("Die Auswahl gilt für diese VS-Code-Sitzung.", "Your choice applies to this VS Code session.", uri));
                    }
                }
            }
            const layers = cfg(uri).inspect<string>(key);
            if ((layers?.workspaceFolderValue ?? layers?.workspaceValue ?? choice) !== choice) {
                void vscode.window.showInformationMessage(local(
                    "Für diesen Arbeitsbereich gilt die Projekteinstellung " + section + "." + key + ".",
                    "This workspace overrides " + section + "." + key + ".", uri));
            }
            for (const refresh of preferenceListeners) { refresh(); }
        });
    }
    preferenceListeners.add(sendPreferences);
    subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration(section + ".language", uri) || e.affectsConfiguration(section + ".layout", uri)) {
            sendPreferences();
        }
    }), vscode.workspace.onDidChangeTextDocument(e => { if (e.contentChanges.length) { changed(e.document.uri.fsPath); } }),
        panel.webview.onDidReceiveMessage(m => {
            if (!m || typeof m !== "object") { return; }
            if (m.action === "ready") {
                if (!started) { started = true; void start(); }
                else {
                    flush();
                    void panel.webview.postMessage({type:"reset", revision, lang, layout:layout(), name:path.basename(uri.fsPath)});
                    for (let i=0; i<history.length; i+=48) {
                        void panel.webview.postMessage({type:"batch", revision, events:history.slice(i,i+48)});
                    }
                    if (stale) { void panel.webview.postMessage({type:"stale",revision}); }
                }
            } else if (m.revision === revision) {
                switch (m.action) {
                    case "language":
                        if (m.lang === "de" || m.lang === "en") { savePreference("language", m.lang); }
                        break;
                    case "layout":
                        if (m.layout === "code" || m.layout === "split" || m.layout === "below") { savePreference("layout", m.layout); }
                        break;
                    case "input": run?.answer(m.id, m.value); break;
                    case "stop":
                        if (run) { run.stop(); }
                        else if (!history.length) { ++revision; void panel.webview.postMessage({type:"reset",revision,lang,layout:layout(),name:path.basename(uri.fsPath)}); record({type:"done",reason:"cancelled"}); }
                        break;
                    case "restart": void start(); break;
                    case "close": panel.dispose(); break;
                }
            }
        }));
    panel.onDidDispose(() => {
        preferenceListeners.delete(sendPreferences);
        closed = true; run?.stop(); clearTimeout(flushTimer);
        sourceWatchers.forEach(w => w.dispose()); subscriptions.forEach(d => d.dispose());
        history.length = 0; queue = [];
    });
    ctx.subscriptions.push(panel);
    panel.webview.html = html.replaceAll("{{nonce}}", nonce).replaceAll("{{csp}}", panel.webview.cspSource)
        .replace(/\{\{asset:([\w.-]+)\}\}/g, (_, file: string) => panel.webview.asWebviewUri(vscode.Uri.joinPath(media,file)).toString());
}

export function activate(ctx: vscode.ExtensionContext) {
    profileState = ctx.globalState;
    ctx.subscriptions.push(vscode.commands.registerCommand(command, (resource?: vscode.Uri) => {
        const doc = vscode.window.activeTextEditor?.document;
        const uri = resource instanceof vscode.Uri ? resource : doc?.uri;
        if (!vscode.workspace.isTrusted) { return; }
        if (!uri || uri.scheme !== "file" || !(uri.fsPath.endsWith(".py") || doc?.uri.toString() === uri.toString() && doc.languageId === "python")) {
            void vscode.window.showInformationMessage(local("Öffne eine gespeicherte Python-Datei.", "Open a saved Python file.")); return;
        }
        openVisualizer(ctx, uri);
    }));
    const refresh = new vscode.EventEmitter<void>();
    ctx.subscriptions.push(refresh, vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration(section)) { refresh.fire(); }
    }), vscode.languages.registerCodeLensProvider({language:"python",scheme:"file"}, {
        onDidChangeCodeLenses: refresh.event,
        provideCodeLenses(doc) {
            return vscode.workspace.isTrusted && cfg(doc.uri).get("codeLens")
                ? [new vscode.CodeLens(new vscode.Range(0,0,0,0), {title:local("Ausführung visualisieren","Visualize execution",doc.uri), command, arguments:[doc.uri]})] : [];
        }
    }));
}
