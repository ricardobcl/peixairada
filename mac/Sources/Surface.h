// A picture another program draws, shown in the board's window (2026-12-23): what the app and that program say to each
// other. The picture is an IOSurface, shared, never copied: the program hands its port over once, then a word each time
// it changed, and the window's next frame has it. What the hand does on it comes back as events. Everything is a Mach
// message, since only one can carry a surface. The app opens a port under a name nobody could guess and tells the page
// that name and a word; a plugin's page gives both to its program (on its stdin, never in its arguments), which says the
// word with its surface: without it, or from another user's process, nothing is taken.
//
// A plugin's program uses this file as it is, from C or as a Swift module's or bridging header: docs/PLUGINS.md, "A
// program's own picture". Public calls alone.
#ifndef PEIX_SURFACE_H
#define PEIX_SURFACE_H

#include <IOSurface/IOSurfaceRef.h>
#include <bsm/libbsm.h>
#include <mach/mach.h>
#include <servers/bootstrap.h>
#include <stdbool.h>
#include <string.h>
#include <unistd.h>

enum { PEIX_SURFACE = 0x70780001, PEIX_CHANGED = 0x70780002, PEIX_EVENT = 0x70780003 };

// What the hand did. `x` and `y` are shares of the picture, 0 to 1 from its top left; past them, a drag that left it.
enum {
  PEIX_DOWN = 1, PEIX_DRAG, PEIX_UP, // the mouse's button
  PEIX_SCROLL, // `dx`, `dy` shares of the picture too; `phase` NSEvent's, `momentum` its momentum's
  PEIX_PINCH, // `dx` how much more, NSEvent's magnification; `phase`
  PEIX_MOVE, // the pointer, no button down
  PEIX_KEY_DOWN, PEIX_KEY_UP, // `code` the Mac's key code, `text` what it types; none with ⌘ held: those are the board's
  PEIX_FLAGS, // ⇧ ⌃ ⌥ or caps lock went down or up
  PEIX_SHOWN, // `phase` 1 the picture is on show, 0 it is not
  PEIX_KEYS, // `phase` 1 it has the keys, 0 it lost them
  PEIX_END, // its place shut: nothing more comes, and the next one has another name. An app that crashed says nothing
            // of it: peix_changed is false then
};

typedef struct {
  mach_msg_header_t head; // its local port is where the events go
  mach_msg_body_t body;
  mach_msg_port_descriptor_t surface;
  char word[40];
} peix_surface_t;

typedef struct {
  mach_msg_header_t head;
} peix_changed_t;

typedef struct {
  mach_msg_header_t head;
  uint32_t kind, phase, momentum, flags; // `flags` NSEvent's modifierFlags
  uint32_t code, clicks;
  double x, y, dx, dy, at; // `at` NSEvent's timestamp, seconds since the Mac started
  char text[32];
} peix_event_t;

typedef union {
  mach_msg_header_t head;
  peix_surface_t surface;
  peix_event_t event;
  char room[512];
} peix_any_t;

static inline mach_port_t peix_port(void) {
  mach_port_t port = MACH_PORT_NULL;
  mach_port_limits_t limits = {.mpl_qlimit = 256};
  if (mach_port_allocate(mach_task_self(), MACH_PORT_RIGHT_RECEIVE, &port) != KERN_SUCCESS) return MACH_PORT_NULL;
  mach_port_insert_right(mach_task_self(), port, port, MACH_MSG_TYPE_MAKE_SEND);
  mach_port_set_attributes(mach_task_self(), port, MACH_PORT_LIMITS_INFO, (mach_port_info_t)&limits, MACH_PORT_LIMITS_INFO_COUNT);
  return port;
}

static inline void peix_port_end(mach_port_t port) {
  mach_port_deallocate(mach_task_self(), port);
  mach_port_mod_refs(mach_task_self(), port, MACH_PORT_RIGHT_RECEIVE, -1);
}

// ---- the program's half ----------------------------------------------------------------------------------------------

/// The app's port, by the name the page was given; none when the app is gone or never opened it.
static inline mach_port_t peix_join(const char *_Nonnull name) {
  mach_port_t port = MACH_PORT_NULL;
  return bootstrap_look_up(bootstrap_port, name, &port) == KERN_SUCCESS ? port : MACH_PORT_NULL;
}

/// The surface to show from now on, the first or another; `events` is a peix_port() of the program's own.
static inline bool peix_give(mach_port_t app, IOSurfaceRef _Nonnull surface, mach_port_t events, const char *_Nonnull word) {
  peix_surface_t told;
  memset(&told, 0, sizeof told);
  told.head.msgh_bits = MACH_MSGH_BITS_COMPLEX | MACH_MSGH_BITS(MACH_MSG_TYPE_COPY_SEND, MACH_MSG_TYPE_MAKE_SEND);
  told.head.msgh_size = sizeof told;
  told.head.msgh_remote_port = app;
  told.head.msgh_local_port = events;
  told.head.msgh_id = PEIX_SURFACE;
  told.body.msgh_descriptor_count = 1;
  told.surface.name = IOSurfaceCreateMachPort(surface);
  told.surface.disposition = MACH_MSG_TYPE_MOVE_SEND;
  told.surface.type = MACH_MSG_PORT_DESCRIPTOR;
  strlcpy(told.word, word, sizeof told.word);
  if (mach_msg(&told.head, MACH_SEND_MSG | MACH_SEND_TIMEOUT, sizeof told, 0, MACH_PORT_NULL, 1000, MACH_PORT_NULL) == MACH_MSG_SUCCESS) return true;
  mach_port_deallocate(mach_task_self(), told.surface.name);
  return false;
}

/// It changed: the window's next frame has it. False once the app is gone; a queue that is full has said it already.
static inline bool peix_changed(mach_port_t app) {
  peix_changed_t told;
  memset(&told, 0, sizeof told);
  told.head.msgh_bits = MACH_MSGH_BITS(MACH_MSG_TYPE_COPY_SEND, 0);
  told.head.msgh_size = sizeof told;
  told.head.msgh_remote_port = app;
  told.head.msgh_id = PEIX_CHANGED;
  kern_return_t went = mach_msg(&told.head, MACH_SEND_MSG | MACH_SEND_TIMEOUT, sizeof told, 0, MACH_PORT_NULL, 0, MACH_PORT_NULL);
  return went == MACH_MSG_SUCCESS || went == MACH_SEND_TIMED_OUT;
}

/// The next event on the program's own port, waited for; false when the port is gone or it was not one.
static inline bool peix_hear(mach_port_t events, peix_event_t *_Nonnull event) {
  peix_any_t got;
  memset(&got, 0, sizeof got);
  if (mach_msg(&got.head, MACH_RCV_MSG, 0, sizeof got, events, 0, MACH_PORT_NULL) != MACH_MSG_SUCCESS) return false;
  if (got.head.msgh_id != PEIX_EVENT || got.head.msgh_size != sizeof *event) return mach_msg_destroy(&got.head), false;
  *event = got.event;
  event->text[sizeof event->text - 1] = 0;
  return true;
}

// ---- the app's half --------------------------------------------------------------------------------------------------

/// A port of the app's under that name, for this login's processes; none when the name could not be had.
static inline mach_port_t peix_open(const char *_Nonnull name) {
  mach_port_t port = peix_port();
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  if (port == MACH_PORT_NULL || bootstrap_register(bootstrap_port, (char *)name, port) == KERN_SUCCESS) return port;
#pragma clang diagnostic pop
  peix_port_end(port);
  return MACH_PORT_NULL;
}

/// The next word come: PEIX_SURFACE with its surface and where its events go, PEIX_CHANGED, -1 for one refused, 0 for
/// none. Taken only from a process of this user's, a surface only with the word; `from` is that process, and a change is
/// taken from it alone.
static inline int peix_next(mach_port_t port, const char *_Nonnull word, audit_token_t *_Nonnull from,
                            IOSurfaceRef _Nullable *_Nonnull CF_RETURNS_RETAINED surface, mach_port_t *_Nonnull events) {
  peix_any_t got;
  memset(&got, 0, sizeof got);
  mach_msg_option_t how = MACH_RCV_MSG | MACH_RCV_TIMEOUT | MACH_RCV_TRAILER_TYPE(MACH_MSG_TRAILER_FORMAT_0) | MACH_RCV_TRAILER_ELEMENTS(MACH_RCV_TRAILER_AUDIT);
  kern_return_t came = mach_msg(&got.head, how, 0, sizeof got, port, 0, MACH_PORT_NULL);
  if (came == MACH_RCV_TOO_LARGE) return -1; // the kernel threw it away
  if (came != MACH_MSG_SUCCESS) return 0;
  audit_token_t who = ((mach_msg_audit_trailer_t *)((char *)&got + round_msg(got.head.msgh_size)))->msgh_audit;
  bool mine = audit_token_to_euid(who) == geteuid();

  if (mine && got.head.msgh_id == PEIX_CHANGED && !(got.head.msgh_bits & MACH_MSGH_BITS_COMPLEX) && !memcmp(&who, from, sizeof who)) return PEIX_CHANGED;

  if (mine && got.head.msgh_id == PEIX_SURFACE && got.head.msgh_size == sizeof got.surface && (got.head.msgh_bits & MACH_MSGH_BITS_COMPLEX) &&
      got.surface.body.msgh_descriptor_count == 1 && got.surface.surface.type == MACH_MSG_PORT_DESCRIPTOR && MACH_PORT_VALID(got.head.msgh_remote_port)) {
    got.surface.word[sizeof got.surface.word - 1] = 0;
    IOSurfaceRef shown = strcmp(got.surface.word, word) ? NULL : IOSurfaceLookupFromMachPort(got.surface.surface.name);
    if (shown) {
      mach_port_deallocate(mach_task_self(), got.surface.surface.name);
      *from = who;
      *surface = shown;
      *events = got.head.msgh_remote_port; // a send right, the caller's now
      return PEIX_SURFACE;
    }
  }

  mach_msg_destroy(&got.head); // its rights with it
  return -1;
}

/// An event to the program, never waited for; false once it is gone.
static inline bool peix_say(mach_port_t events, const peix_event_t *_Nonnull event) {
  peix_event_t told = *event;
  told.head.msgh_bits = MACH_MSGH_BITS(MACH_MSG_TYPE_COPY_SEND, 0);
  told.head.msgh_size = sizeof told;
  told.head.msgh_remote_port = events;
  told.head.msgh_local_port = MACH_PORT_NULL;
  told.head.msgh_id = PEIX_EVENT;
  kern_return_t went = mach_msg(&told.head, MACH_SEND_MSG | MACH_SEND_TIMEOUT, sizeof told, 0, MACH_PORT_NULL, 0, MACH_PORT_NULL);
  return went == MACH_MSG_SUCCESS || went == MACH_SEND_TIMED_OUT;
}

#endif
