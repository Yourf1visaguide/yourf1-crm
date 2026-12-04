import CircleLoader, { FullScreenLoader, LineLoader, WorkspaceLoader, WorkspaceLoadingLine } from "@/components/resuable-components/loader"
import React from 'react'

function page() {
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