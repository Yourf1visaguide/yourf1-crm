import { notFound } from "next/navigation"
import CircleLoader, { LineLoader, WorkspaceLoader, WorkspaceLoadingLine } from "@/components/resuable-components/loader"
import React from 'react'

function page() {
  if (process.env.NODE_ENV === "production") notFound()
  return (
    <div>
      <CircleLoader />
      <LineLoader />
      <WorkspaceLoader />
      <WorkspaceLoadingLine />
      {/* <FullScreenLoader loader={true} text="Loading" /> */}

    </div>
  )
}

export default page