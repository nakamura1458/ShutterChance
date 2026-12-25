"use client";

import { useEffect, useState } from "react";

export function usePreviewUrls(files: File[]) {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    const createdUrls = files.map((file) =>
      URL.createObjectURL(file)
    );

    // Publish object URLs while keeping their cleanup tied to the files.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrls(createdUrls);


    return () => {
      createdUrls.forEach((url) =>
        URL.revokeObjectURL(url)
      );
    };

  }, [files]);


  return urls;
}