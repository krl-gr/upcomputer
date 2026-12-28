import ObjectiveC
import UIKit

func check(_ passed: Bool, _ message: String) {
  if !passed {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
  }
}

/// React Native's scroll view component: holds the scroll view and passes its events on.
final class ScrollComponent: UIView, RCTScrollableProtocol, UIScrollViewDelegate {
  let scrollView = UIScrollView()
  let listeners = NSHashTable<AnyObject>.weakObjects()

  init() {
    super.init(frame: CGRect(x: 0, y: 0, width: 400, height: 600))
    scrollView.frame = bounds
    scrollView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    scrollView.contentInset.top = 100
    scrollView.contentSize = CGSize(width: 400, height: 3000)
    scrollView.contentOffset.y = -100
    scrollView.delegate = self
    addSubview(scrollView)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is unused") }

  func addScrollListener(_ listener: any NSObject & UIScrollViewDelegate) { listeners.add(listener) }
  func removeScrollListener(_ listener: any NSObject & UIScrollViewDelegate) { listeners.remove(listener) }

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    for listener in listeners.allObjects { (listener as! UIScrollViewDelegate).scrollViewDidScroll?(scrollView) }
  }
}

/// What the keyboard controller does to a chat's scroll view each time it enters a window.
func changeClass(_ scrollView: UIScrollView) {
  let current: AnyClass = object_getClass(scrollView)!
  let prefix = "KC_NoScrollRect_"
  guard !NSStringFromClass(current).hasPrefix(prefix) else { return }
  let name = prefix + NSStringFromClass(current)
  let next: AnyClass = NSClassFromString(name) ?? {
    let created: AnyClass = objc_allocateClassPair(current, name, 0)!
    objc_registerClassPair(created)
    return created
  }()
  object_setClass(scrollView, next)
}

/// What the page's own view does on each layout pass.
@MainActor
func layOut(_ keeper: UpScrollTopKeeper, _ component: ScrollComponent) {
  keeper.follow(component.scrollView, in: component)
}

@MainActor
func makePage() -> (keeper: UpScrollTopKeeper, component: ScrollComponent) {
  let keeper = UpScrollTopKeeper()
  let component = ScrollComponent()
  changeClass(component.scrollView)
  layOut(keeper, component)
  return (keeper, component)
}

/// A fold: the page changes width, and UIKit moves it before the bar over it settles.
func fold(_ component: ScrollComponent, width: CGFloat, bar: CGFloat, uikitOffset: CGFloat) {
  component.frame.size.width = width
  component.scrollView.contentInset.top = bar
  component.scrollView.contentOffset.y = uikitOffset
}

// A chat that leaves its window and comes back can scroll, and its page can then be released.
@MainActor
func testReturningToWindow() {
  let component = ScrollComponent()
  weak var released: UpScrollTopKeeper?
  autoreleasepool {
    let keeper = UpScrollTopKeeper()
    released = keeper
    for turn in 0..<3 {
      changeClass(component.scrollView)
      layOut(keeper, component)
      layOut(keeper, component)
      check(component.listeners.allObjects.count == 1, "A page in a window must listen once")
      changeClass(component.scrollView)
      component.scrollView.contentOffset.y = CGFloat(turn * 10)
      keeper.stopListening()
      check(component.listeners.allObjects.isEmpty, "A page outside a window must not listen: React Native recycles scroll views")
    }
  }
  check(released == nil, "The keeper must be released")
  component.scrollView.contentOffset.y = 50
}

// A page at its top stays there, also when the bar settles after the width.
@MainActor
func testKeepsTop() {
  let (keeper, component) = makePage()
  fold(component, width: 800, bar: 60, uikitOffset: -100)
  layOut(keeper, component)
  check(component.scrollView.contentOffset.y == -60, "A page at its top must stay there after unfolding")
  component.scrollView.contentInset.top = 70
  component.scrollView.contentOffset.y = -40
  check(component.scrollView.contentOffset.y == -70, "A page at its top must stay there while the bar settles")
}

// The same for a page that changes width while it is outside the window.
@MainActor
func testKeepsTopFromOutsideWindow() {
  let (keeper, component) = makePage()
  keeper.stopListening()
  fold(component, width: 800, bar: 60, uikitOffset: -100)
  changeClass(component.scrollView)
  layOut(keeper, component)
  check(component.scrollView.contentOffset.y == -60, "A page at its top must stay there when it comes back in another width")
}

// A page scrolled further down is left alone.
@MainActor
func testLeavesScrolledPage() {
  let (keeper, component) = makePage()
  component.scrollView.contentOffset.y = 500
  fold(component, width: 800, bar: 60, uikitOffset: 480)
  layOut(keeper, component)
  check(component.scrollView.contentOffset.y == 480, "A page scrolled down must be left to UIKit")
}

MainActor.assumeIsolated {
  testReturningToWindow()
  testKeepsTop()
  testKeepsTopFromOutsideWindow()
  testLeavesScrolledPage()
}
print("Scroll top tests passed")
