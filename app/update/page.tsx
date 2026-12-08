import { redirect } from "next/navigation";

export default function UpdatePage() {
  redirect("/home?view=update");
}
