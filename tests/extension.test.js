const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");

function makeEnvironment(directory) {
    // Relocatable 3.14 builds may put the launcher symlink's directory in
    // pyvenv.cfg. Resolve only the base interpreter that makes this fixture.
    // The extension still launches the selected venv as-is.
    const executable=process.env.PLV_PYTHON||"python3";
    const creator=path.isAbsolute(executable)?fs.realpathSync(executable):executable;
    execFileSync(creator,["-m","venv","--without-pip",directory]);
}

function setup(t, trusted, visible=true) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "PLV Projekt "));
    t.after(() => fs.rmSync(directory, { recursive:true, force:true }));
    class Uri {
        constructor(file) { this.fsPath=file; this.scheme="file"; }
        static file(file) { return new Uri(file); }
        static joinPath(uri,...parts) { return Uri.file(path.join(uri.fsPath,...parts)); }
        toString() { return this.fsPath; }
    }
    const uri = Uri.file(path.join(directory,"lesson.py"));
    fs.writeFileSync(uri.fsPath,"import sys\nprint(sys.prefix)\n");
    const doc = {uri,isDirty:false,languageId:"python"};
    const messages = [], picked = [], alerts=[], reveals=[];
    const userSettings={}, workspaceSettings={}, writes=[], profile=new Map();
    const reject={settings:false,profile:false};
    const disposable = {dispose(){}};
    let command, receive, changed, disposePanel, ready=false;
    const interpreter = path.join(directory,"Chosen env",process.platform==="win32"?"Scripts/python.exe":"bin/python");
    const vscode = {
        Uri,ViewColumn:{Active:1,Beside:-2},ConfigurationTarget:{Global:1},env:{language:"en"},
        RelativePattern:class {},EventEmitter:class{dispose(){}},
        window:{activeTextEditor:{document:doc},showInformationMessage:(message,action)=>new Promise(resolve=>alerts.push({message,action,resolve})),createWebviewPanel(){
            ready=true;
            return {visible,reveal:()=>reveals.push(true),webview:{
                cspSource:"'self'",asWebviewUri:v=>v,postMessage:m=>{messages.push(m);return Promise.resolve(true);},
                onDidReceiveMessage:fn=>{receive=fn;return disposable;}
            },onDidDispose:fn=>{disposePanel=fn;},dispose:()=>disposePanel?.()};
        }},
        extensions:{getExtension:()=>({activate:async()=>({environments:{
            getActiveEnvironmentPath:u=>{picked.push(u.fsPath);return {id:"selected",path:interpreter};},
            resolveEnvironment:async active=>({executable:{uri:Uri.file(active.path)}})
        }})})},
        workspace:{isTrusted:trusted,textDocuments:[doc],getWorkspaceFolder:()=>({uri:Uri.file(directory)}),
            getConfiguration:()=>({
                get:(key,def)=>workspaceSettings[key]??userSettings[key]??def,
                inspect:key=>({globalValue:userSettings[key],workspaceValue:workspaceSettings[key]}),
                async update(key,value,target){
                    if(reject.settings){throw Error("Settings file cannot be edited");}
                    writes.push([key,value,target]);userSettings[key]=value;
                }
            }),onDidChangeConfiguration:()=>disposable,
            onDidChangeTextDocument:fn=>{changed=fn;return disposable;},
            createFileSystemWatcher:()=>({...disposable,onDidChange(){},onDidDelete(){}})},
        commands:{registerCommand:(_id,fn)=>{command=fn;return disposable;}},
        languages:{registerCodeLensProvider:()=>disposable}
    };
    const previous=Module._load;
    Module._load=function(name,...args){return name==="vscode"?vscode:previous.call(this,name,...args);};
    let extension;
    try {
        delete require.cache[require.resolve("../out/extension")];
        extension=require("../out/extension");
    } finally { Module._load=previous; }
    const ctx={globalState:{get:key=>profile.get(key),update:async(key,value)=>{
        if(reject.profile){throw Error("Profile is read-only");}
        if(value===undefined){profile.delete(key);}else{profile.set(key,value);}
    }},extensionUri:Uri.file(root),subscriptions:[],asAbsolutePath:p=>path.join(root,p)};
    extension.activate(ctx);
    t.after(()=>ctx.subscriptions.forEach(s=>s.dispose()));
    return {directory,doc,picked,messages,alerts,reveals,reject,profile,userSettings,workspaceSettings,writes,post:m=>receive(m),open:()=>command(uri),ready:()=>receive({action:"ready"}),
        panelCreated:()=>ready,change:()=>changed({document:doc,contentChanges:[{}]})};
}

test("untrusted workspace never starts the visualizer",t=>{
    const f=setup(t,false);f.open();assert.equal(f.panelCreated(),false);assert.deepEqual(f.picked,[]);
});
test("unsaved file stays untouched and no interpreter is activated",t=>{
    const f=setup(t,true);f.doc.isDirty=true;f.open();f.ready();
    assert.equal(f.messages.flatMap(m=>m.events||[]).at(-1).reason,"dirty");
    assert.deepEqual(f.picked,[]);
});
test("selected interpreter API response starts a real virtual environment with spaces; a source edit marks the recording",async t=>{
    const f=setup(t,true), environment=path.join(f.directory,"Chosen env");
    makeEnvironment(environment);
    f.open();assert.deepEqual(f.picked,[]);f.ready();
    const packets=()=>f.messages.flatMap(m=>m.events||[]);
    for(let i=0;i<100 && !packets().some(e=>e.type==="done");i++){await new Promise(r=>setTimeout(r,40));}
    assert.equal(f.messages.find(m=>m.type==="reset").lang,"de");
    assert.deepEqual(f.picked,[f.doc.uri.fsPath]);
    assert.equal(packets().at(-1).reason,"ok");
    assert.ok(packets().some(e=>e.info?.text===environment));
    f.change();assert.equal(f.messages.at(-1).type,"stale");
});

test("a live input in a hidden panel offers a local notification; stale notifications cannot reopen it",async t=>{
    const f=setup(t,true,false), env=path.join(f.directory,"Chosen env");
    makeEnvironment(env);
    fs.writeFileSync(f.doc.uri.fsPath,"input('first')\ninput('second')");
    f.open();f.ready();
    const waitFor=async check=>{
        for(let i=0;i<100 && !check();i++){await new Promise(r=>setTimeout(r,25));}
        assert.ok(check());
    };
    await waitFor(()=>f.alerts.length===1);
    const revision=f.messages.find(m=>m.type==="reset").revision;
    f.alerts[0].resolve(f.alerts[0].action);
    await waitFor(()=>f.messages.some(m=>m.type==="focusInput" && m.id===1));
    f.post({action:"input",revision,id:1,value:"hello"});
    await waitFor(()=>f.alerts.length===2);
    f.post({action:"stop",revision});
    f.alerts[1].resolve(f.alerts[1].action);
    await new Promise(r=>setImmediate(r));
    assert.equal(f.reveals.length,1);
});

test("an English editor starts in German at the code and saves deliberate choices across panels",async t=>{
    const f=setup(t,true);f.doc.isDirty=true;
    const open=()=>{f.open();f.ready();return f.messages.findLast(m=>m.type==="reset");};
    const first=open();
    assert.deepEqual([first.lang,first.layout],["de","code"]);
    assert.deepEqual(f.writes,[]);
    f.post({action:"language",lang:"en",revision:first.revision});
    f.post({action:"layout",layout:"split",revision:first.revision});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.writes,[["language","en",1],["layout","split",1]]);
    const later=open();assert.deepEqual([later.lang,later.layout],["en","split"]);
    f.post({action:"language",lang:"de",revision:later.revision});
    f.post({action:"layout",layout:"code",revision:later.revision});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(f.userSettings,{language:"de",layout:"code"});
    const restored=open();assert.deepEqual([restored.lang,restored.layout],["de","code"]);
});
test("explicit workspace language auto follows VS Code; changing the user preference leaves the workspace intact",async t=>{
    const f=setup(t,true);f.doc.isDirty=true;f.workspaceSettings.language="auto";
    f.open();f.ready();const first=f.messages.find(m=>m.type==="reset");
    assert.equal(first.lang,"en");
    f.post({action:"language",lang:"de",revision:first.revision});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.userSettings.language,"de");assert.equal(f.workspaceSettings.language,"auto");
    assert.equal(f.messages.at(-1).lang,"en");assert.equal(f.alerts.length,1);
});

test("an unwritable settings file preserves all layouts, language and workspace precedence",async t=>{
    const f=setup(t,true);f.doc.isDirty=true;f.reject.settings=true;
    const reopen=()=>{f.open();f.ready();return f.messages.findLast(m=>m.type==="reset");};
    const choose=async(action,options)=>{
        f.post({action,revision:f.messages.findLast(m=>m.type==="reset").revision,...options});
        await new Promise(resolve=>setImmediate(resolve));
    };
    reopen();await choose("layout",{layout:"below"});await choose("language",{lang:"en"});
    assert.equal(f.messages.at(-1).layout,"below");assert.equal(reopen().lang,"en");
    assert.equal(f.profile.get("fallback.layout").value,"below");
    assert.deepEqual(f.userSettings,{});assert.deepEqual(f.alerts,[]);
    f.workspaceSettings.layout="code";assert.equal(reopen().layout,"code");
    delete f.workspaceSettings.layout;f.reject.settings=false;await choose("layout",{layout:"split"});
    assert.equal(reopen().layout,"split");assert.equal(f.userSettings.layout,"split");
    assert.equal(f.profile.has("fallback.layout"),false);
    f.reject.settings=f.reject.profile=true;await choose("layout",{layout:"below"});
    assert.equal(reopen().layout,"below");assert.equal(f.alerts.length,1);
});
