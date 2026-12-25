import { ServerResponse } from 'http';
import { ApiHelper, ApiRouter, IApiBase, ServerRequest, langHelper } from 'lupine.api';
import { BadRequestException, HttpException } from '../shared/http-exceptions';
import { adminAudit } from './admin-audit';
import { redirectUri } from './admin-site-backup';
import { getSchedule } from './site-backup';
import { CloudStorage, STORAGE_KINDS, StorageUse, deleteStorage, getStorage, listStorages, saveStorage, storageTarget, storageUses } from './cloud-storage';

/**
 * Admin › Cloud storage (the dev admin): the storages with their keys (cloud-storage.ts) and who uses them. Connect,
 * disconnect and test are those of the backups (/site-backup/connect …: each storage is a target of them).
 */
export class AdminCloudStorage implements IApiBase {
  protected router = new ApiRouter();

  constructor() {
    this.router.use('/state', this.state.bind(this));
    this.router.post('/save', this.save.bind(this));
    this.router.post('/remove', this.remove.bind(this));
    this.router.post('/use', this.use.bind(this));
  }

  public getRouter(): ApiRouter {
    return this.router;
  }

  private body(req: ServerRequest): any {
    const data = req.locals.json();
    if (!data || Array.isArray(data)) throw new BadRequestException(langHelper.getLang('shared:wrong_data'));
    return data;
  }

  /** what the browser gets of one: which secrets there are, not what they are */
  private async shown(s: CloudStorage, usedBy: string[]) {
    const info = STORAGE_KINDS.find((k) => k.kind === s.kind)!;
    const options: { [name: string]: string } = {};
    const secrets: string[] = [];
    for (const f of info.fields) {
      if (!f.secret) options[f.name] = s.options[f.name] || '';
      else if (s.options[f.name]) secrets.push(f.name);
    }
    const t = storageTarget(s);
    const missing = t.ready ? await t.ready().catch((e) => String(e?.message || e)) : null;
    return { id: s.id, kind: s.kind, label: s.label, options, secrets, missing, connect: !!t.connect, usedBy };
  }

  /** the names of what uses a storage */
  private async usersOf(uses: { use: StorageUse; id: string }[], targets: string[], id: string) {
    return [...(targets.includes(id) ? ['Backups'] : []), ...uses.filter((u) => u.id === id).map((u) => u.use.label)];
  }

  private async usesNow() {
    const out = [];
    for (const use of storageUses()) out.push({ use, ...(await use.get().catch((e) => ({ id: '', note: String(e?.message || e), busy: undefined }))) });
    return out;
  }

  async state(req: ServerRequest, res: ServerResponse) {
    const uses = await this.usesNow();
    const { targets } = await getSchedule();
    const storages = [];
    for (const s of await listStorages()) storages.push(await this.shown(s, await this.usersOf(uses, targets, s.id)));
    return ApiHelper.sendJson(req, res, {
      status: 'ok',
      kinds: STORAGE_KINDS as any,
      storages: storages as any,
      uses: uses.map(({ use, id, note, busy }) => ({ name: use.name, label: use.label, none: use.none, hint: use.hint || '', kinds: use.kinds, id, note: note || '', busy: !!busy })),
      redirectUri: redirectUri(req),
    });
  }

  // { id? | kind, label, options }: a secret that is left empty stays as it was
  async save(req: ServerRequest, res: ServerResponse) {
    try {
      const data = this.body(req);
      const s = await saveStorage(data);
      await adminAudit(req, 'cloud-storage.save', { id: s.id, label: s.label, added: !data.id });
      return ApiHelper.sendJson(req, res, { status: 'ok', id: s.id });
    } catch (e: any) {
      throw e instanceof HttpException ? e : new BadRequestException(e?.message);
    }
  }

  async remove(req: ServerRequest, res: ServerResponse) {
    const id = String(this.body(req).id || '');
    const users = await this.usersOf(await this.usesNow(), (await getSchedule()).targets, id);
    if (users.length) throw new BadRequestException(`It is in use: ${users.join(', ')}. Choose another one there first.`);
    try {
      await deleteStorage(id);
    } catch (e: any) {
      throw new BadRequestException(e?.message);
    }
    await adminAudit(req, 'cloud-storage.remove', { id });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }

  // { use, id }: what uses a storage takes another one ('': none)
  async use(req: ServerRequest, res: ServerResponse) {
    const data = this.body(req);
    const use = storageUses().find((u) => u.name === data.use);
    if (!use) throw new BadRequestException('Unknown use: ' + data.use);
    const id = String(data.id || '');
    const s = id ? await getStorage(id) : null;
    if (id && (!s || !use.kinds.includes(s.kind))) throw new BadRequestException('This storage can\'t be used for it');
    try {
      await use.set(id);
    } catch (e: any) {
      throw new BadRequestException(e?.message);
    }
    await adminAudit(req, 'cloud-storage.use', { use: use.name, id });
    return ApiHelper.sendJson(req, res, { status: 'ok' });
  }
}
