import { DocumentMedia, isDocumentMedia } from "@/apis/FileSystem/Document";
import { constructPath } from "@/apis/FileSystem/util";
import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import Image from 'next/image';
import { useEffect, useEffectEvent, useState } from "react";
import styles from './ImageViewerView.module.css';
import { useTranslation } from "react-i18next";
import { unwrap } from "result";

function ErrorMessage(message: string) {
  return (
    <div className={styles.container}>
      <div className={['content', styles['text-content']].join(' ')}>
        {message}
      </div>
    </div>
  );
}

export default function ImageViewerView(props: WindowProps) {
  const { application, args, windowContext } = props;
  const { t } = useTranslation('common');

  const fs = application.apis.fileSystem;
  const path = args;

  const [image] = useState(() => {
    const node = unwrap(fs.getNode(path));
    return node && isDocumentMedia(node) ? node : null;
  });

  function updateWindowTitle(image: DocumentMedia) {
    const window = application.compositor.getById(windowContext.id);
    if (!window) { return; }

    const path = constructPath(image);

    window.title = `${path} - Image`;

    application.compositor.update(window);
  }

  const onImageChange = useEffectEvent(updateWindowTitle);

  useEffect(() => {
    if (!image) { return; }

    const unsubscribe = fs.subscribe(image, () => {
      onImageChange(image);
    });

    onImageChange(image);

    return () => { unsubscribe(); };
  }, [fs, image]);

  if (!path) { return ErrorMessage(t('image.no_image_to_load')); }
  if (!image) { return ErrorMessage(t('image.loading')); }

  return (
    <div className={styles.container}>
      <div className="content">
        <div className={styles.image}>
          {image.kind === 'video' ? (
            <video
              className={styles.video}
              src={image.source}
              title={image.description}
              autoPlay
              muted
              loop
              controls
              playsInline
            />
          ) : <Image
            draggable={false}
            src={image.source}
            fill
            quality={100}
            style={{
              objectFit: 'contain',
            }}
            sizes="400px, 800px, 1024px"
            alt={image.description}
          />}
        </div>
      </div>
    </div>
  );
}
