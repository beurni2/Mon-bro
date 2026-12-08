// A link the app has no screen for (a Lab link in a build without the Lab, whose route
// metro.config.js leaves out, or any other) opens the app's start, which sends each person where
// they belong, rather than Expo Router's own page.
import { Redirect } from "expo-router";

export default function NotFound() {
  return <Redirect href="/" />;
}
