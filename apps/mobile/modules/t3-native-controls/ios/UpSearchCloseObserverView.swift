import ExpoModulesCore
import UIKit

/// Reports when someone closes the search of the screen around it. UIKit's own close button in an
/// integrated search field never reaches the search bar's delegate, only the search controller's.
final class UpSearchCloseObserverView: ExpoView {
  let onClose = EventDispatcher()
  private let watcher = UpSearchCloseWatcher()

  /// Finds the search around this view. Called whenever a search opens or is restored, because the
  /// screen can get its search controller after this view mounts.
  func watch() { watcher.watch(from: self) }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    watcher.onClose = { [weak self] in self?.onClose() }
  }
}

@MainActor
final class UpSearchCloseWatcher: NSObject, UISearchControllerDelegate {
  var onClose: (() -> Void)?
  private var openedInTab: Int?

  func watch(from view: UIView) {
    var responder: UIResponder? = view
    while let current = responder {
      if let screen = current as? UIViewController, let search = screen.navigationItem.searchController {
        guard search.delegate == nil || search.delegate === self else { return }
        search.delegate = self
        openedInTab = screen.tabBarController?.selectedIndex
        return
      }
      responder = current.next
    }
  }

  func willPresentSearchController(_ searchController: UISearchController) {
    openedInTab = searchController.presentingViewController?.tabBarController?.selectedIndex ?? openedInTab
  }

  func willDismissSearchController(_ searchController: UISearchController) {
    // UIKit also closes the search when its screen goes away: a push, or another tab.
    guard let screen = searchController.presentingViewController, screen.transitionCoordinator == nil,
      screen.tabBarController?.selectedIndex == openedInTab
    else { return }
    onClose?()
  }
}
