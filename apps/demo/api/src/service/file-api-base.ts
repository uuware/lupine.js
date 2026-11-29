import { ServerResponse } from 'http';
import { ServerRequest, serveStaticFileStream } from 'lupine.api';

export const sendFile = async (req: ServerRequest, res: ServerResponse, filename: string, contentType?: string) => {
  await serveStaticFileStream(
    req,
    res,
    filename,
    filename,
    {
      maxAge: 2592000,
    },
    contentType
  );
  return true;
};

export const sendVideo = async (req: ServerRequest, res: ServerResponse, filename: string) => {
  await serveStaticFileStream(
    req,
    res,
    filename,
    filename,
    {
      maxAge: 2592000,
    },
    'video/mp4'
  );
  return true;
};
