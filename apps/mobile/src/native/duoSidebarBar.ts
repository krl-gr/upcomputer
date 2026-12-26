// Measured on an unfolded iPhone Duo: UIKit's glass bar buttons take 52 points there, not 44, and
// the bar's margins with the gap beside the title take 52, not 32.
const PHONE = { margins: 32, button: 44 };
const DUO = { margins: 52, button: 52 };

/** `V5StackHeader`'s width for a header's buttons and margins, as an unfolded Duo's sidebar draws them. */
export function duoSidebarItemsWidth(itemsWidth: number) {
  return DUO.margins + ((itemsWidth - PHONE.margins) / PHONE.button) * DUO.button;
}
