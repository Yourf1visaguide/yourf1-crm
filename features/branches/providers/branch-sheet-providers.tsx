"use client";

import dynamic from "next/dynamic";

import { FullScreenLoader, LineLoader } from "@/components/resuable-components/loader";

import { useBranchSheet } from "../store/use-branch-sheet";

const loading = (text: string) =>
  function Loading() {
    return <FullScreenLoader loader={<LineLoader />} text={text} />;
  };

const NewBranchSheet = dynamic(() => import("../components/new-branch-sheet"), {
  loading: loading("Loading Branch Form"),
});

const EditBranchSheet = dynamic(() => import("../components/edit-branch-sheet"), {
  loading: loading("Loading Branch Form"),
});

const ViewBranchSheet = dynamic(() => import("../components/view-branch-sheet"), {
  loading: loading("Loading Branch"),
});

const DeactivateBranchDialog = dynamic(() => import("../components/deactivate-branch-dialog"));

const DeleteBranchDialog = dynamic(() => import("../components/delete-branch-dialog"));

export default function BranchSheetProviders() {
  const type = useBranchSheet((state) => state.type);
  const isOpen = useBranchSheet((state) => state.isOpen);

  if (!isOpen) return null;

  return (
    <>
      {type === "new" && <NewBranchSheet />}
      {type === "edit" && <EditBranchSheet />}
      {type === "view" && <ViewBranchSheet />}
      {type === "deactivate" && <DeactivateBranchDialog />}
      {type === "delete" && <DeleteBranchDialog />}
    </>
  );
}
