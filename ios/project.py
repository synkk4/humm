"""Prepare an XcodeGen project for a device-only Tauri build."""
import json
import shutil
from pathlib import Path

root = Path("src-tauri/gen/apple")
assets = root / "Assets.xcassets"
icons = assets / "AppIcon.appiconset"
icons.mkdir(parents=True, exist_ok=True)
meta = {"author": "xcode", "version": 1}
(assets / "Contents.json").write_text(json.dumps({"info": meta}))
shutil.copy("/tmp/humm-icons/ios/AppIcon-512@2x.png", icons / "icon.png")
image = dict(filename="icon.png", idiom="universal", platform="ios", size="1024x1024")
(icons / "Contents.json").write_text(json.dumps({"info": meta, "images": [image]}))
for name in ("main.mm", "Bridge.swift", "Widgets.swift"):
    shutil.copy(Path("ios") / name, root)
shutil.copy("src-tauri/target/aarch64-apple-ios/release/libhumm_lib.a", root)

config = json.loads(Path("src-tauri/tauri.conf.json").read_text())
ios = config["bundle"]["iOS"]
versions = dict(CFBundleVersion=ios["bundleVersion"], CFBundleShortVersionString=config["version"])
group = {"com.apple.security.application-groups": ["group.com.synkk4.humm"]}
frameworks = ["AVFoundation", "CoreGraphics", "Metal", "MetalKit", "QuartzCore", "Security", "UIKit",
              "WebKit", "Foundation", "CoreFoundation", "SystemConfiguration", "Network"]
app = dict(
    type="application", platform="iOS", sources=["main.mm", "Bridge.swift", "Assets.xcassets"],
    settings=dict(base=dict(PRODUCT_NAME="humm", PRODUCT_BUNDLE_IDENTIFIER=config["identifier"],
                            ASSETCATALOG_COMPILER_APPICON_NAME="AppIcon",
                            OTHER_LDFLAGS=["$(inherited)", "$(PROJECT_DIR)/libhumm_lib.a", "-lc++", "-lz", "-lsqlite3"])),
    info=dict(path="Info.plist", properties=dict(
        **versions, CFBundleDisplayName="humm", UILaunchScreen={}, LSRequiresIPhoneOS=True,
        NSBonjourServices=["_humm._tcp"], NSLocalNetworkUsageDescription="Sync your journal with your computer.")),
    entitlements=dict(path="humm.entitlements", properties=group),
    dependencies=[dict(sdk=f + ".framework") for f in frameworks] +
                 [dict(target="HummWidgets", embed=True)],
    scheme=dict(gatherCoverageData=False))
widgets = dict(
    type="app-extension", platform="iOS", sources=["Widgets.swift"],
    settings=dict(base=dict(PRODUCT_BUNDLE_IDENTIFIER=config["identifier"]+".widgets", SKIP_INSTALL="YES")),
    info=dict(path="WidgetInfo.plist", properties=dict(
        **versions, CFBundleDisplayName="humm", NSExtension=dict(NSExtensionPointIdentifier="com.apple.widgetkit-extension"))),
    entitlements=dict(path="Widgets.entitlements", properties=group))
project = dict(name="humm", options=dict(deploymentTarget=dict(iOS=ios["minimumSystemVersion"])),
               settings=dict(base=dict(SWIFT_VERSION="5.0", TARGETED_DEVICE_FAMILY="1,2")),
               targets=dict(humm_iOS=app, HummWidgets=widgets))
(root / "project.json").write_text(json.dumps(project, indent=2))
