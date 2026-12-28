#!/bin/bash
set -euo pipefail
module_dir=$(cd "$(dirname "$0")/.." && pwd)
sdk=$(xcrun --sdk macosx --show-sdk-path)
compiler=$(xcrun --find swiftc)
output=$(mktemp -d)
trap 'rm -rf "$output"' EXIT
# Compile the real class; only the React Native bridge is stubbed.
python3 - "$module_dir" "$output/main.swift" <<'PYTHON'
import sys
from pathlib import Path
module = Path(sys.argv[1])
source = (module / "ios/UpScrollTopKeeper.swift").read_text().replace("import React\n", "")
stubs = """
@objc protocol RCTScrollableProtocol {
  func addScrollListener(_ listener: any NSObject & UIScrollViewDelegate)
  func removeScrollListener(_ listener: any NSObject & UIScrollViewDelegate)
}
"""
Path(sys.argv[2]).write_text(source + "\n" + stubs + "\n" + (module / "tests/ios/main.swift").read_text())
PYTHON
"$compiler" -target "$(uname -m)-apple-ios18.0-macabi" -sdk "$sdk" \
  -F "$sdk/System/iOSSupport/System/Library/Frameworks" \
  "$output/main.swift" -o "$output/scroll-top-tests"
"$output/scroll-top-tests"
