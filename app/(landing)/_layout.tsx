import { Stack } from "expo-router";
import Navbar from "../../components/Navbar";

export default function LandingLayout() {
  return (
    <>
      <Navbar/>
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
