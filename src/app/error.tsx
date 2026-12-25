"use client";

import { Failed } from "@/components/failed";
import { Lone } from "@/components/lone";

export default function PageError(props: { error: unknown; retry: () => void }) {
  return (
    <Lone title="This page could not be opened">
      <Failed {...props} />
    </Lone>
  );
}
