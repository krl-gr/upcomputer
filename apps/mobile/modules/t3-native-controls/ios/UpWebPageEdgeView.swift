import ExpoModulesCore
import UIKit
import WebKit

/// Wraps a web view whose page draws up to the top itself. UIKit lays its scroll-edge effect, in
/// the app's colors, over any scroll view under a bar, and beside a list that is a flat strip over
/// the page's own top.
final class UpWebPageEdgeView: ExpoView {
  var hidesTopEffect = false {
    didSet { if hidesTopEffect != oldValue { apply() } }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    // The web view is only created once it is in a window itself, which is after this one.
    if window != nil { DispatchQueue.main.async { [weak self] in self?.apply() } }
  }

  private func apply() {
    guard #available(iOS 26.0, *) else { return }
    findWebView()?.scrollView.topEdgeEffect.isHidden = hidesTopEffect
  }

  private func findWebView() -> WKWebView? {
    var level: [UIView] = subviews
    while !level.isEmpty {
      if let webView = level.lazy.compactMap({ $0 as? WKWebView }).first { return webView }
      level = level.flatMap(\.subviews)
    }
    return nil
  }
}
