// The fields asked for the focus since `focus.mockClear()`, by their test ids: React Native's TextInput mock keeps
// `focus` as a mock on its prototype, and each call's `this` is the input.
import { TextInput } from "react-native";

export const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
export const focused = () => focus.mock.contexts.map((input) => (input as { props: { testID?: string } }).props.testID);
