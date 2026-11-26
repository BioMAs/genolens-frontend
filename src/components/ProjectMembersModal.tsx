/**
 * ProjectMembersModal - Modal for managing project collaborators.
 *
 * Features:
 * - List all project members with their roles
 * - Invite new members by email
 * - Change member roles (ADMIN/USER)
 * - Remove members from project
 * - Owner-only actions (invite, remove, role changes)
 *
 * The body lives in `StudyMembers`, which the study page shows in place; this modal wraps it.
 */
"use client";

import { Dialog } from "@/components/ui/dialog";
import StudyMembers from "@/components/study/StudyMembers";

interface ProjectMembersModalProps {
  projectId: string;
  projectOwnerId: string;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function ProjectMembersModal({
  projectId,
  projectOwnerId,
  currentUserId,
  isOpen,
  onClose,
}: ProjectMembersModalProps) {
  if (!isOpen) return null;

  return (
    <Dialog open onClose={onClose} title="Project Members" size="lg">
      <StudyMembers
        projectId={projectId}
        projectOwnerId={projectOwnerId}
        currentUserId={currentUserId}
      />
    </Dialog>
  );
}
