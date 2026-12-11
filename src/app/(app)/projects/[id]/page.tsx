"use client";

import { useParams } from "next/navigation";
import { ProjectPage } from "@/components/code-projects/project-page";

export default function ProjectDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <ProjectPage projectId={id} />;
}
