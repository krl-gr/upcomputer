import UIKit

/// Keeps a page that rests at its top there when its window changes width: folding or unfolding an
/// iPhone Duo, or rotating. The bar over the page changes height with the width, but UIKit keeps
/// the old offset or moves it too far, which leaves the page's title under the bar or above the
/// screen. A page scrolled further down is left to UIKit.
@MainActor
final class UpScrollTopKeeper {
  /// UIKit settles the new insets over several layout passes after the width changes.
  private static let settleTime: CFTimeInterval = 1

  private weak var scrollView: UIScrollView?
  private var observation: NSKeyValueObservation?
  private var width: CGFloat = 0
  private var topInset: CGFloat = 0
  private var restsAtTop = false
  private var holdUntil: CFTimeInterval = 0
  private var isRestoring = false

  /// Call from each layout pass of the view around the scroll view.
  func follow(_ next: UIScrollView) {
    if next !== scrollView {
      scrollView = next
      width = 0
      restsAtTop = false
      holdUntil = 0
      observation = next.observe(\.contentOffset) { [weak self] _, _ in
        MainActor.assumeIsolated { self?.offsetChanged() }
      }
    }
    guard next.bounds.width > 0 else { return }
    if width > 0, abs(width - next.bounds.width) > 0.5, restsAtTop {
      holdUntil = CACurrentMediaTime() + Self.settleTime
    }
    settle(next)
  }

  private func offsetChanged() {
    guard let scrollView, !isRestoring else { return }
    if scrollView.isTracking || scrollView.isDecelerating {
      holdUntil = 0
      record(scrollView)
    } else if isHolding {
      settle(scrollView)
    } else if abs(width - scrollView.bounds.width) <= 0.5, abs(topInset - scrollView.adjustedContentInset.top) <= 0.5 {
      // Any other move in a new geometry is UIKit's own, and says nothing about where the page was.
      record(scrollView)
    }
  }

  private var isHolding: Bool { CACurrentMediaTime() < holdUntil }

  private func settle(_ scrollView: UIScrollView) {
    // Screens that set their own insets place their content themselves.
    guard isHolding, scrollView.contentInsetAdjustmentBehavior != .never else {
      record(scrollView)
      return
    }
    width = scrollView.bounds.width
    topInset = scrollView.adjustedContentInset.top
    guard abs(scrollView.contentOffset.y + topInset) > 0.5 else { return }
    isRestoring = true
    scrollView.contentOffset.y = -topInset
    isRestoring = false
  }

  private func record(_ scrollView: UIScrollView) {
    width = scrollView.bounds.width
    topInset = scrollView.adjustedContentInset.top
    restsAtTop = scrollView.contentOffset.y <= -topInset + 1
  }
}
