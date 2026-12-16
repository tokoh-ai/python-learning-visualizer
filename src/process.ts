import { spawn, ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import * as path from "node:path";

export interface Limits { maxSeconds: number; maxItems: number; maxSnapshotBytes: number }
export interface Packet { type: string; [key: string]: unknown }
type Receive = (packet: Packet) => void;

function killTree(child: ChildProcessWithoutNullStreams) {
    if (!child.pid) { return; }
    if (process.platform === "win32") {
        const killer = spawn(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"),
            ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
        killer.once("error", () => child.kill());
        killer.once("exit", () => child.kill());
    } else {
        try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill(); }
    }
}

export class Recording {
    private readonly token = randomBytes(24).toString("hex");
    private readonly child: ChildProcessWithoutNullStreams;
    private finished = false;
    private remaining: number;
    private started = 0;
    private waiting = 0;
    private timer?: NodeJS.Timeout;
    private bytes = 0;
    private diagnostic = "";
    private buffer = "";
    private readonly decoder = new StringDecoder("utf8");

    constructor(interpreter: string, runner: string, file: string, root: string, limits: Limits, private receive: Receive) {
        this.remaining = limits.maxSeconds * 1000;
        this.child = spawn(interpreter, ["-I", "-B", "-u", runner, file, root], {
            cwd: root, shell: false, windowsHide: true, detached: process.platform !== "win32",
            stdio: ["pipe", "pipe", "pipe"]
        });
        this.child.once("error", err => this.finish("launch", err.message));
        this.child.once("close", (code, signal) => this.finish("crash", this.diagnostic || String(signal ?? code)));
        this.child.stdin.on("error", () => { /* Close/error handler reports a failed process. */ });
        this.child.stdout.on("data", (chunk: Buffer) => this.read(chunk));
        this.child.stderr.on("data", (chunk: Buffer) => {
            this.diagnostic = (this.diagnostic + chunk.toString("utf8").slice(-2000)).slice(-4000);
        });
        this.arm();
        this.child.stdin.write(JSON.stringify({ ...limits, compactTrace: true, deltaFrames: true, token: this.token }) + "\n");
    }

    private arm() {
        this.started = Date.now();
        this.timer = setTimeout(() => this.finish("timeout"), Math.max(1, this.remaining));
    }

    private read(chunk: Buffer) {
        if (this.finished) { return; }
        this.bytes += chunk.length;
        if (this.bytes > 50 * 1024 * 1024) { this.finish("memory_limit"); return; }
        this.buffer += this.decoder.write(chunk);
        let boundary;
        while ((boundary = this.buffer.indexOf("\n")) >= 0 && !this.finished) {
            if (boundary > 4 * 1024 * 1024) { this.finish("protocol"); return; }
            const line = this.buffer.slice(0, boundary);
            this.buffer = this.buffer.slice(boundary + 1);
            let packet;
            try { packet = JSON.parse(line); } catch { this.finish("protocol"); return; }
            if (!packet || packet.token !== this.token || !["step","source","input","done"].includes(packet.type)) {
                this.finish("protocol"); return;
            }
            delete packet.token;
            if (packet.type === "input") {
                if (this.waiting || !Number.isSafeInteger(packet.id) || packet.id < 1) { this.finish("protocol"); return; }
                clearTimeout(this.timer);
                this.remaining -= Date.now() - this.started;
                this.waiting = packet.id;
            }
            if (packet.type === "done") { this.finish(packet.reason, packet.message ?? "", packet); }
            else { this.receive(packet); }
        }
        if (this.buffer.length > 4 * 1024 * 1024) { this.finish("protocol"); }
    }

    answer(id: number, value: string) {
        if (this.finished || !this.waiting || id !== this.waiting || typeof value !== "string" ||
            value.length > 16000 || /[\r\n]/.test(value)) { return false; }
        this.waiting = 0;
        this.arm();
        this.child.stdin.write(JSON.stringify({ id, value, token: this.token }) + "\n");
        return true;
    }

    stop() { this.finish("cancelled"); }

    private finish(reason: string, message = "", details: Packet = { type: "done" }) {
        if (this.finished) { return; }
        this.finished = true;
        clearTimeout(this.timer);
        this.child.stdin.destroy();
        killTree(this.child);
        this.receive({ ...details, type: "done", reason, message, diagnostic: this.diagnostic });
    }
}
