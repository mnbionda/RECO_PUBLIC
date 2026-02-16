import { Stack } from "expo-router";
import Navbar from "../../components/Navbar";

export default function MainLayout() {
  return (
    <>
      <Navbar/>
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
