// `@monbro/domain/text`: rules for text people write, shared by the API and the app (T13, T14), and how a sentence takes
// its values, shared by the app, Studio and the public pages (T47).
export { holdsContactAddress, holdsContactDetails, holdsLink, REMOVED, withoutContactDetails } from "./contact.ts";
export { fill } from "./fill.ts";
export { tidyNote } from "./note.ts";
export { givesPhoneNumber, holdsPhoneNumber, PHONE_DIGITS } from "./phone.ts";
