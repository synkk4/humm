from pathlib import Path
import json, shutil, yaml

root = Path("src-tauri/gen/apple")
spec = root / "project.yml"
shutil.copytree("/tmp/humm-icons/ios", root / "Assets.xcassets/AppIcon.appiconset", dirs_exist_ok=True)
project = yaml.safe_load(spec.read_text())
app = project["targets"]["humm_iOS"]
config = json.loads(Path("src-tauri/tauri.conf.json").read_text())
versions = dict(CFBundleVersion=config["bundle"]["iOS"]["bundleVersion"],
                CFBundleShortVersionString=config["version"])
app["info"]["properties"].update(versions, NSLocalNetworkUsageDescription="Sync your journal with your computer.")
group = {"com.apple.security.application-groups": ["group.com.synkk4.humm"]}
app["entitlements"]["properties"] = group
app["settings"]["base"]["SWIFT_VERSION"] = "5.0"
app["preBuildScripts"] = []
shutil.copy("ios/Bridge.swift", root / "Sources")
shutil.copy("ios/Widgets.swift", root)
library = root / "Externals/arm64/release" / Path(app["dependencies"][0]["framework"]).name
library.parent.mkdir(parents=True, exist_ok=True)
shutil.copy("src-tauri/target/aarch64-apple-ios/release/libhumm_lib.a", library)
app["dependencies"].append(dict(target="HummWidgets", embed=True))
project["targets"]["HummWidgets"] = dict(
    type="app-extension", platform="iOS", sources=["Widgets.swift"],
    settings=dict(base=dict(PRODUCT_BUNDLE_IDENTIFIER=config["identifier"]+".widgets",
                            SWIFT_VERSION="5.0", SKIP_INSTALL="YES")),
    info=dict(path="WidgetInfo.plist", properties=dict(**versions, NSExtension=dict(
        NSExtensionPointIdentifier="com.apple.widgetkit-extension"))),
    entitlements=dict(path="Widgets.entitlements", properties=group))
spec.write_text(yaml.safe_dump(project, sort_keys=False))
