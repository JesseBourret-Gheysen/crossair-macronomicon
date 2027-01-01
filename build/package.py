"""Makes the desktop apps from the official Electron zips, without unpacking them (so Mac links and Linux
permissions survive being built on Windows).

  python build/package.py <folder with the electron-v*.zip files>

Checks each zip against the checksums that came with the electron npm package.
"""
import hashlib, io, json, os, plistlib, subprocess, sys, tarfile, tempfile, zipfile
from concurrent.futures import ProcessPoolExecutor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "release")
APP = ["package.json", "dist/crossair-macronomicon.html", "electron/main.cjs", "electron/preload.cjs", "electron/icon.png",
       "ATTRIBUTION.md", "LICENSE-m75tool.txt"]
START_SH = b"""#!/bin/sh
# Some systems (such as Ubuntu 24.04) block the sandbox Electron uses. The app only shows its own page, so in
# that case it runs without the sandbox.
cd "$(dirname "$0")" || exit 1
if unshare --user --map-root-user true 2>/dev/null; then exec ./crossair-macronomicon "$@"; fi
exec ./crossair-macronomicon --no-sandbox "$@"
"""


def read(path):
    with open(os.path.join(ROOT, path), "rb") as f:
        return f.read()


def app_files():
    package = json.loads(read("package.json"))
    slim = {k: package[k] for k in ("name", "version", "description", "main", "type")}
    return {p: json.dumps(slim).encode() if p == "package.json" else read(p) for p in APP}


def source(folder, target):
    version = json.loads(read("node_modules/electron/package.json"))["version"]
    name = f"electron-v{version}-{target}.zip"
    with open(os.path.join(folder, name), "rb") as f:
        data = f.read()
    if hashlib.sha256(data).hexdigest() != json.loads(read("node_modules/electron/checksums.json"))[name]:
        raise SystemExit(f"{name} does not match its checksum")
    return zipfile.ZipFile(io.BytesIO(data))


def windows(folder):
    path = os.path.join(OUT, "CrossairMacronomicon-Windows.zip")
    with source(folder, "win32-x64") as src, zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for item in src.infolist():
            if item.is_dir() or item.filename == "resources/default_app.asar":
                continue
            data, name = src.read(item), item.filename
            if name == "electron.exe":
                with tempfile.TemporaryDirectory() as tmp:
                    a, b = os.path.join(tmp, "in.exe"), os.path.join(tmp, "out.exe")
                    with open(a, "wb") as f:
                        f.write(data)
                    subprocess.run(["node", os.path.join(ROOT, "build", "set-exe-icon.mjs"), a, b], check=True)
                    with open(b, "rb") as f:
                        data = f.read()
                name = "Crossair Macronomicon.exe"
            out.writestr("Crossair Macronomicon/" + name, data)
        for name, data in app_files().items():
            out.writestr("Crossair Macronomicon/resources/app/" + name, data)
        out.writestr("Crossair Macronomicon/README.md", read("README.md"))
    return path


def linux(folder):
    path = os.path.join(OUT, "CrossairMacronomicon-Linux.tar.gz")
    with source(folder, "linux-x64") as src, tarfile.open(path, "w:gz", compresslevel=6) as out:
        def add(name, data, mode):
            info = tarfile.TarInfo("Crossair Macronomicon/" + name)
            info.size, info.mode, info.mtime = len(data), mode, 1767200000
            out.addfile(info, io.BytesIO(data))
        for item in src.infolist():
            if item.is_dir() or item.filename == "resources/default_app.asar":
                continue
            name = "crossair-macronomicon" if item.filename == "electron" else item.filename
            add(name, src.read(item), (item.external_attr >> 16) & 0o777 or 0o644)
        for name, data in app_files().items():
            add("resources/app/" + name, data, 0o644)
        add("start.sh", START_SH, 0o755)
        add("README.md", read("README.md"), 0o644)
    return path


def mac(folder, arch, label):
    path = os.path.join(OUT, f"CrossairMacronomicon-Mac-{label}.zip")
    base, new = "Electron.app/", "Crossair Macronomicon.app/"
    with source(folder, f"darwin-{arch}") as src, zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for item in src.infolist():
            name = item.filename
            if name in ("LICENSE", "LICENSES.chromium.html"):
                out.writestr(name, src.read(item))
                continue
            if not name.startswith(base) or name.endswith("Resources/default_app.asar"):
                continue
            data = src.read(item)
            if name == base + "Contents/Info.plist":
                info = plistlib.loads(data)
                info.update(CFBundleName="Crossair Macronomicon", CFBundleDisplayName="Crossair Macronomicon", CFBundleIdentifier="local.crossairmacronomicon.app",
                            CFBundleShortVersionString="1.2.0", CFBundleVersion="1.2.0")
                info.pop("ElectronAsarIntegrity", None)
                data = plistlib.dumps(info)
            elif name == base + "Contents/Resources/electron.icns":
                data = read("build/icon.icns")
            entry = zipfile.ZipInfo(new + name[len(base):], item.date_time)
            entry.create_system, entry.external_attr, entry.compress_type = 3, item.external_attr, zipfile.ZIP_DEFLATED
            out.writestr(entry, data)
        for name, data in app_files().items():
            entry = zipfile.ZipInfo(new + "Contents/Resources/app/" + name, (2026, 12, 30, 0, 0, 0))
            entry.create_system, entry.external_attr, entry.compress_type = 3, 0o100644 << 16, zipfile.ZIP_DEFLATED
            out.writestr(entry, data)
        entry = zipfile.ZipInfo("README.md", (2026, 12, 30, 0, 0, 0))
        entry.create_system, entry.external_attr = 3, 0o100644 << 16
        out.writestr(entry, read("README.md"))
    return path


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        jobs = [pool.submit(windows, sys.argv[1]), pool.submit(linux, sys.argv[1]),
                pool.submit(mac, sys.argv[1], "arm64", "AppleSilicon"), pool.submit(mac, sys.argv[1], "x64", "Intel")]
        for job in jobs:
            path = job.result()
            print(os.path.basename(path), f"{os.path.getsize(path) / 1e6:.0f} MB")
    html = os.path.join(OUT, "CrossairMacronomicon.html")
    with open(html, "wb") as f:
        f.write(read("dist/crossair-macronomicon.html"))
    print("CrossairMacronomicon.html")
