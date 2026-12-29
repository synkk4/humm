import json, plistlib, sys, zipfile
from pathlib import Path
from datetime import datetime

ipa, url, date = sys.argv[1:]
source = Path("source.json")
data = json.loads(source.read_text())
app = data["apps"][0]
if not url.startswith("https://github.com/synkk4/humm/releases/download/") or not url.endswith(".ipa"):
    raise ValueError(url)
with zipfile.ZipFile(ipa) as archive:
    info = plistlib.loads(archive.read("Payload/humm.app/Info.plist"))
    extensions = [plistlib.loads(archive.read(p)) for p in archive.namelist()
                  if p.endswith(".appex/Info.plist")]
    if info["CFBundleIdentifier"] != "com.synkk4.humm" or app["bundleIdentifier"] != info["CFBundleIdentifier"]:
        raise ValueError("app identity changed")
    if [e["CFBundleIdentifier"] for e in extensions] != ["com.synkk4.humm.widgets"]:
        raise ValueError("extension identity changed")
    for key in ["CFBundleVersion", "CFBundleShortVersionString"]:
        if extensions[0][key] != info[key]:
            raise ValueError(key)
version = dict(version=str(info["CFBundleShortVersionString"]), buildVersion=str(info["CFBundleVersion"]),
               date=date, downloadURL=url, size=Path(ipa).stat().st_size, minOSVersion="16.0")
def identity(item):
    return item["version"], item["buildVersion"]
versions = {identity(item): item for item in app["versions"]}
versions[identity(version)] = version
app["versions"] = sorted(versions.values(), key=lambda v: datetime.fromisoformat(v["date"].replace("Z","+00:00")), reverse=True)
source.write_text(json.dumps(data, indent=2)+"\n")
