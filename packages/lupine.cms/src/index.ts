// lupine.cms: pages as documents (JSON) made in a designer, shown by lupine.native on every platform (the web with
// SSR, iOS, Android, macOS, Windows, HarmonyOS, mini programs). This entry is for apps: the blocks, the renderer, the
// pages. The server: 'lupine.cms/api'; the designer: 'lupine.cms/designer' (lupine.web, in the admin).

import './blocks/layout';
import './blocks/basic';
import './blocks/nav';
import './blocks/menus';
import './blocks/data';
import './blocks/social';
import './blocks/board';
import './blocks/schedule';
import './blocks/app';
import './blocks/chart';
import './blocks/embed';

export * from './shared/model';
export { evaluate, check as checkExpr, template, FUNCTIONS } from './shared/expr';
export { resolveValue, resolveText, pickText } from './shared/values';
export type { ValueScope } from './shared/values';
export { migrateDoc } from './shared/migrate';
export { validateDoc, errorsOf } from './shared/validate';
export type { Problem } from './shared/validate';
export { matchPath, checkPath, splitLang } from './shared/routes';
export * as tree from './shared/tree';

export { defineBlock, defineFunction, getBlock, allBlocks, blockSchemas, functionList, labelOf, markAppBlocks } from './blocks/registry';
export type { Block, BlockDef, BlockSchema, FieldDef, FieldType, SlotDef, BlockCategory, CmsFunction, FunctionContext } from './blocks/registry';
export type { BlockArgs } from './render/args';
export type { RenderCtx } from './render/context';
export { slotOrDrop, hrefOf, textStyle, num } from './blocks/common';

export { renderNode, renderNodes, renderDoc } from './render/render';
export { runActions } from './render/actions';
export { navigator, setNavigator, pathIn, appLang, setAppLang, isExternal } from './render/nav';
export { setCmsPack, cmsPack } from './render/pack';
export { setPackPreview, packPreview } from './render/pack-update';
export type { PackReader } from './render/pack';
export { loadRoute, pageAnswer, keptAnswer, preloadPage, setCmsServer, clearCmsCache, cmsData, cmsFlow, cmsMember, cmsMemberWith, setMemberProof, setPushDevice, cmsPushDevice, cmsCall, watchLive, reloadPages, assetUrl, cmsStaticBase } from './render/client';
export type { MemberProvider, MemberProof, PushDevice } from './render/client';
export type { RouteAnswer, RouteRequest, DataAnswer } from './render/client';
export { outbox, flushOutbox, queueWrite } from './render/outbox';
export type { OutboxItem } from './render/outbox';
export { formOf } from './blocks/data';
export type { FormApi } from './blocks/data';
export { checkValue, checkRecord, errorText, FIELD_KINDS } from './shared/collections';
export type { CollectionDef, CollectionField, FieldKind, AccessRule, CollectionAction, Filter, FormCollection, ValueError, RecordErrors } from './shared/collections';
export { CmsApp, CmsPage, CmsRoute, CmsView, CmsTree, shownPage } from './render/view';
export { localState, setLocal, changeList } from './render/local';
export { toStyle, colorValue } from './render/style';
export { setAccent } from './render/accent';
export { addCmsTexts, cmsText, cmsLanguages, L } from './shared/i18n';
export type { CmsTexts } from './shared/i18n';
export { zhSite } from './i18n/zh-site';
