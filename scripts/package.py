"""Reproducible VSIX, full source archive and exercises using the standard library."""
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "package.json").read_text())
NAME = META["name"] + "-" + META["version"]


def xml(element):
    return ET.tostring(element, encoding="utf-8", xml_declaration=True)


def manifest():
    root = ET.Element("PackageManifest", Version="2.0.0", xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011")
    section = ET.SubElement(root, "Metadata")
    ET.SubElement(section, "Identity", Id=META["name"], Version=META["version"], Language="de-DE", Publisher=META["publisher"])
    ET.SubElement(section, "DisplayName").text = META["displayName"]
    ET.SubElement(section, "Description").text = json.loads((ROOT / "package.nls.json").read_text(encoding="utf-8"))["description"]
    ET.SubElement(section, "License").text = "extension/LICENSE.md"
    ET.SubElement(section, "Categories").text = ",".join(META["categories"])
    properties = ET.SubElement(section, "Properties")
    ET.SubElement(properties, "Property", Id="Microsoft.VisualStudio.Code.Engine", Value=META["engines"]["vscode"])
    install = ET.SubElement(root, "Installation")
    ET.SubElement(install, "InstallationTarget", Id="Microsoft.VisualStudio.Code")
    ET.SubElement(root, "Dependencies")
    assets = ET.SubElement(root, "Assets")
    ET.SubElement(assets, "Asset", Type="Microsoft.VisualStudio.Code.Manifest", Path="extension/package.json", Addressable="true")
    ET.SubElement(assets, "Asset", Type="Microsoft.VisualStudio.Services.Content.Details", Path="extension/README.md", Addressable="true")
    ET.SubElement(assets, "Asset", Type="Microsoft.VisualStudio.Services.Content.License", Path="extension/LICENSE.md", Addressable="true")
    return xml(root)


def content_types():
    root = ET.Element("Types", xmlns="http://schemas.openxmlformats.org/package/2006/content-types")
    for ext, mime in {"json":"application/json","js":"application/javascript","css":"text/css","html":"text/html","svg":"image/svg+xml","md":"text/markdown","py":"text/plain","vsixmanifest":"text/xml"}.items():
        ET.SubElement(root, "Default", Extension=ext, ContentType=mime)
    return xml(root)


def write(archive, name, data):
    info = ZipInfo(name, (2020,1,1,0,0,0))
    info.external_attr = 0o100644 << 16
    archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)


def files(*names):
    paths = [ROOT / name for name in names]
    for path in paths:
        if (not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(ROOT)
                or any((ROOT / parent).is_symlink() for parent in path.relative_to(ROOT).parents)):
            raise ValueError(f"Missing or unexpected package input: {path.name}")
    return paths


def package_bytes(path):
    if path == ROOT / "README.md":
        # Der verlinkte GitHub-Download ist selbst das Ergebnis des Builds.
        lines = path.read_bytes().splitlines(keepends=True)
        return b"".join(line for line in lines if not line.rstrip().endswith(b"<!-- github-only -->"))
    return path.read_bytes()


def main():
    shared = files("LICENSE.md","SECURITY.md","docs/visualizer.png",
                   "package.json","package.nls.json","package.nls.de.json","README.md",
                   "media/app.js","media/index.html","media/lesson.js","media/story.js","media/path.js","media/language.js",
                   "media/model.js","media/travel.js","media/source.js","media/style.css","media/icon.svg","python/runner.py","python/instrument.py",
                   "media/logic.js","media/logic-language.js","media/logic-view.js","media/logic.css","python/logic.py",
                   "python/snapshot.py","docs/ARCHITEKTUR.md","docs/BEDIENUNG.md","docs/GRENZEN.md",
                   "docs/SICHERHEIT.md","docs/TESTS.md","examples/kisten.py","examples/referenzen.py","examples/rekursion.py",
                   "examples/teilbarkeit.py","examples/quiz.py","examples/quiz_loesung.py","docs/LOGIK.md",
                   "examples/woerter.py","examples/messwerte.py","examples/summen.py","examples/bericht.py",
                   "examples/textregeln.py","examples/README.md")
    runtime = sorted(shared + files("out/extension.js","out/process.js"))
    with ZipFile(ROOT / (NAME + ".vsix"), "w") as archive:
        write(archive,"extension.vsixmanifest",manifest())
        write(archive,"[Content_Types].xml",content_types())
        for file in runtime:
            write(archive,"extension/"+file.relative_to(ROOT).as_posix(),package_bytes(file))
    source = sorted(shared + files("package-lock.json","tsconfig.json",".gitignore",".gitattributes",".vscode/launch.json",
                                   "src/extension.ts","src/process.ts","scripts/package.py",
                                   "tests/test_runner.py","tests/workbench.py","tests/webview.py","tests/lesson.test.js","tests/compare.py",
                                   "tests/logic.test.js","tests/logic_ui.py","tests/connections.test.js","tests/connections_ui.py",
                                   "tests/model.test.js","tests/extension.test.js","tests/process.test.js","tests/requirements-ui.txt","tests/scale.js",
                                   "tests/curriculum.test.js","tests/route_project/main.py","tests/route_project/netz.py","tests/route_project/suche.py"))
    with ZipFile(ROOT / (NAME + "-source.zip"), "w") as archive:
        for file in source:
            write(archive, META["name"]+"/"+file.relative_to(ROOT).as_posix(),package_bytes(file))
    with ZipFile(ROOT / (NAME + "-beispiele.zip"), "w") as archive:
        write(archive,"Lernbeispiele/LICENSE.md",(ROOT / "LICENSE.md").read_bytes())
        for file in sorted(shared):
            if file.parent == ROOT / "examples":
                write(archive,"Lernbeispiele/"+file.name,file.read_bytes())
    print(NAME+".vsix", NAME+"-source.zip", NAME+"-beispiele.zip")


if __name__ == "__main__":
    main()
