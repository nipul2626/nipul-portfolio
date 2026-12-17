import { existsSync } from "node:fs";
import path from "node:path";
import { Experience } from "@/components/Experience";
import { RESUME_PATH } from "@/config/chapters";

export default function Page() {
  const hasResume = existsSync(path.join(process.cwd(), "public", RESUME_PATH));
  return <Experience hasResume={hasResume} />;
}
