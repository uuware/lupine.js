// QuickJS, and a collector that works in slices. The one of QuickJS looks for cycles among all objects at once, which takes
// 50 ms with 400000 of them. The same can be done with any part of them: what is referenced from outside of the part keeps a
// count, so it stays, and with it what it needs. A cycle that isn't all in one part is found when a later one has all of it.
#include "quickjs-amalgam.c"

#include "slices.h"

typedef struct {
    JSGCObjectHeader **list; // outside, with a reference from garbage; each is held
    size_t count, size;
    bool failed;
} Outside;

// mark functions get no argument of their own
static _Thread_local Outside outside;
static _Thread_local struct list_head *kept;

// JS_GC_MARK: it is in this slice
static void slice_decref(JSRuntime *rt, JSGCObjectHeader *p)
{
    if (JS_GC_MARK(p))
        JS_REF_COUNT(p)--;
}

static void slice_keep(JSRuntime *rt, JSGCObjectHeader *p)
{
    if (JS_GC_MARK(p) && ++JS_REF_COUNT(p) == 1) {
        // it looked like garbage
        list_del(&p->link);
        list_add_tail(&p->link, kept);
    }
}

static void slice_incref(JSRuntime *rt, JSGCObjectHeader *p)
{
    if (JS_GC_MARK(p))
        JS_REF_COUNT(p)++;
}

static void slice_hold(JSRuntime *rt, JSGCObjectHeader *p)
{
    if (JS_GC_MARK(p) || outside.failed)
        return;
    if (outside.count == outside.size) {
        size_t size = outside.size ? outside.size * 2 : 256;
        JSGCObjectHeader **list = realloc(outside.list, size * sizeof(*list));
        if (!list) {
            outside.failed = true;
            return;
        }
        outside.list = list;
        outside.size = size;
    }
    outside.list[outside.count++] = p;
    JS_REF_COUNT(p)++;
}

static void slice_release(JSRuntime *rt, JSGCObjectHeader *p)
{
    switch (JS_GC_TYPE(p)) {
    case JS_GC_OBJ_TYPE_JS_OBJECT:
        JS_FreeValueRT(rt, JS_MKPTR(JS_TAG_OBJECT, p));
        break;
    case JS_GC_OBJ_TYPE_FUNCTION_BYTECODE:
        JS_FreeValueRT(rt, JS_MKPTR(JS_TAG_FUNCTION_BYTECODE, p));
        break;
    case JS_GC_OBJ_TYPE_SHAPE:
        js_free_shape(rt, (JSShape *)p);
        break;
    case JS_GC_OBJ_TYPE_VAR_REF:
        free_var_ref(rt, (JSVarRef *)p);
        break;
    case JS_GC_OBJ_TYPE_ASYNC_FUNCTION:
        js_async_function_free(rt, (JSAsyncFunctionData *)p);
        break;
    case JS_GC_OBJ_TYPE_JS_CONTEXT:
        JS_FreeContext((JSContext *)p);
        break;
    default:
        abort();
    }
}

// the last of those that were looked at: what comes after it is new. (Only compared: when it is gone, some more count as new.)
static _Thread_local struct list_head *seen;

// Most garbage is young, so the newest come first, then the oldest. Those that stay go to the other end: new ones are looked
// at once more with the next of the old.
static size_t run_slice(JSRuntime *rt, size_t max, bool young)
{
    struct list_head slice, *el, *el1;
    size_t n = 0, i;

    init_list_head(&slice);
    while (n < max && !list_empty(&rt->gc_obj_list)) {
        el = young ? rt->gc_obj_list.prev : rt->gc_obj_list.next;
        if (young && el == seen)
            break;
        list_del(el);
        if (young)
            list_add(el, &slice);
        else
            list_add_tail(el, &slice);
        JS_GC_MARK(list_entry(el, JSGCObjectHeader, link)) = 1;
        n++;
    }
    // what they give to each other doesn't count
    list_for_each(el, &slice)
        mark_children(rt, list_entry(el, JSGCObjectHeader, link), slice_decref);
    init_list_head(&rt->tmp_obj_list);
    list_for_each_safe(el, el1, &slice) {
        if (JS_REF_COUNT(list_entry(el, JSGCObjectHeader, link)) == 0) {
            list_del(el);
            list_add_tail(el, &rt->tmp_obj_list);
        }
    }
    // those with a count stay, and all that they need
    kept = &slice;
    list_for_each(el, &slice)
        mark_children(rt, list_entry(el, JSGCObjectHeader, link), slice_keep);
    list_for_each(el, &rt->tmp_obj_list)
        mark_children(rt, list_entry(el, JSGCObjectHeader, link), slice_incref);
    // While cycles are freed QuickJS doesn't free others whose count gets 0: those wait
    list_for_each(el, &rt->tmp_obj_list)
        mark_children(rt, list_entry(el, JSGCObjectHeader, link), slice_hold);
    list_for_each_safe(el, el1, &slice) {
        JS_GC_MARK(list_entry(el, JSGCObjectHeader, link)) = 0;
        list_del(el);
        if (young)
            list_add(el, &rt->gc_obj_list);
        else
            list_add_tail(el, &rt->gc_obj_list);
    }
    if (outside.failed) { // no memory for the list: all stay
        list_for_each_safe(el, el1, &rt->tmp_obj_list) {
            JS_GC_MARK(list_entry(el, JSGCObjectHeader, link)) = 0;
            list_del(el);
            list_add_tail(el, &rt->gc_obj_list);
        }
    } else gc_free_cycles(rt);
    if (n < max || !young)
        seen = rt->gc_obj_list.prev;
    Outside held = outside; // finalizers may run JS
    memset(&outside, 0, sizeof(outside));
    for (i = 0; i < held.count; i++)
        slice_release(rt, held.list[i]);
    free(held.list);
    return n;
}

size_t JS_RunGCSlice(JSRuntime *rt, size_t max)
{
    if (rt->gc_phase != JS_GC_PHASE_NONE || rt->in_free)
        return 0;
    size_t n = run_slice(rt, max, true);
    return n < max ? n + run_slice(rt, max - n, false) : n;
}

size_t JS_GetMallocSize(JSRuntime *rt)
{
    return rt->malloc_state.malloc_size;
}

size_t JS_GetMallocCount(JSRuntime *rt)
{
    return rt->malloc_state.malloc_count;
}
