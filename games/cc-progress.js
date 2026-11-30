/* cc-progress: one progress save per game that follows the player across devices (CC-WEB-LAUNCH-1130).
   Built on the cc-sdk saves (games/cc-sdk.js: cc.save / cc.load / cc.onUser), which keep a copy on this device and,
   when the player is logged in, one in their account. The server keeps whichever copy is newer, which is right for a
   document but loses progress when two devices played offline. So this layer never lets "newer" decide: every copy it
   sees (the old pre-account localStorage key, this device's copy, the account's copy) is MERGED with the game's own
   merge function, which must be monotonic (best scores, stars and unlocks only go up), and the merged result is saved
   back everywhere. A guest's progress moves into the account the first time they log in, and nothing is lost if they
   played on two devices.

   Usage (a game loads /games/cc-sdk.js and this file):
     const P = await ccProgress.open({
       slot: "main",                        // cc-sdk slot name (a-z 0-9 _ -)
       legacyKey: "dt-save",                // optional: the game's old localStorage key, read once and kept in sync
       version: 2,
       fresh: () => ({ ... }),              // a brand-new save
       migrate: (old) => newShape,          // optional: any older shape (old.v < version) -> the current shape
       merge: (a, b) => merged,             // monotonic union of two current-shape saves
       onChange: (data, why) => {},         // optional: a merge from another device changed the data ("login" | "sync")
     });
     P.data                // the live save object: change it, then call P.save()
     P.save()              // writes this device now and the account (batched by cc-sdk to ~1 write / 10 s)
     P.user                // {id, name, level, avatar} or null (guest), kept up to date
     P.where()             // "account" | "device": for a short line on the title screen
   Works without the site (no window.cc): it falls back to localStorage only. All calls are safe to make before load. */
(function () {
  "use strict";
  if (window.ccProgress) return;
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function cc() { return window.cc && typeof window.cc.save === "function" ? window.cc : null; }

  function open(o) {
    if (!o || typeof o.fresh !== "function" || typeof o.merge !== "function") throw new Error("ccProgress.open needs fresh() and merge()");
    var slot = o.slot || "main", version = o.version || 1;
    var game = (/\/games\/([a-z0-9-]+)\//.exec(location.pathname) || [])[1] || "";
    function up(d) { // any stored shape -> the current shape, or null
      if (!d || typeof d !== "object") return null;
      if ((d.v || 0) < version && typeof o.migrate === "function") { try { d = o.migrate(d); } catch (e) { return null; } }
      return d && d.v === version ? d : null;
    }
    function mergeAll(list) {
      var out = null;
      for (var i = 0; i < list.length; i++) { var d = up(list[i]); if (!d) continue; out = out ? o.merge(out, d) : d; }
      return out || o.fresh();
    }
    var api = {
      data: o.fresh(), user: null, ready: false,
      where: function () { return api.user ? "account" : "device"; },
      save: function () {
        api.data.at = Date.now();
        lsSet(o.legacyKey || "ccp:" + slot, api.data);
        // only a player whose account copy is already merged in writes through cc-sdk. A guest's progress stays in this
        // game's own key: cc-sdk pushes unsynced device saves on login and the server keeps the newer one, which would
        // let a fresh device overwrite an account's progress before this layer could merge it
        var c = cc(); if (c && api.user && merged === api.user.id) {
          // pull-merge-push: the server keeps whichever copy is NEWER, so a device that hasn't reloaded since another
          // device saved would otherwise replace that progress. Merging the account's copy in first keeps the account a
          // union of every device (dt-save-regression: offline/second-device cases). One read per save, saves are rare.
          var uid = api.user.id;
          chain = chain.then(function () { return readAccount(); }).then(function (acct) {
            if (acct && api.user && api.user.id === uid) {
              var before = key(api.data), m = mergeAll([api.data, acct]);
              if (key(m) !== before) { m.at = Date.now(); api.data = m; lsSet(o.legacyKey || "ccp:" + slot, m); if (typeof o.onChange === "function") { try { o.onChange(m, "sync"); } catch (e) {} } }
            }
            try { return c.save(slot, api.data); } catch (e) { return { local: true, cloud: false }; }
          });
          return chain;
        }
        return Promise.resolve({ local: true, cloud: false });
      }
    };
    var chain = Promise.resolve();
    function key(d) { var t = d.at; d.at = 0; var s = JSON.stringify(d); d.at = t; return s; }
    // the account's own copy: data, null (none yet) or undefined (couldn't read it)
    function readAccount() {
      if (!api.user || !game) return Promise.resolve(undefined);
      return fetch("/api/saves/" + game + "/" + slot, { credentials: "same-origin" })
        .then(function (r) { return r.ok ? r.json() : undefined; }).then(function (j) { return j === undefined ? undefined : j && j.save ? j.save.data : null; })
        .catch(function () { return undefined; });
    }
    var merged = null; // the account id whose copy has been merged into api.data
    function sync(why) { // pull every copy, merge, keep it, push it
      var c = cc(), legacy = lsGet(o.legacyKey || "ccp:" + slot), forUser = api.user ? api.user.id : null;
      // cc.load: this device's cc-sdk copy, or the account's when it is newer (only asked once a player is known, so a
      // guest page never sends account requests)
      var cloud = c && forUser ? Promise.resolve().then(function () { return c.load(slot); }).catch(function () { return null; }) : Promise.resolve(null);
      // cc.load returns only the newer of this device's copy and the account's; read the account's own copy as well, so
      // progress made on another device is merged in even when this device saved more recently
      // undefined = the account could not be read (offline): progress keeps saving on this device and merges next time
      var acct = forUser ? readAccount() : Promise.resolve(undefined);
      return Promise.all([cloud, acct]).then(function (got) {
        var fromCc = got[0], fromAcct = got[1];
        var before = key(api.data);
        api.data = mergeAll([api.data, legacy, fromCc, fromAcct]);
        var changed = key(api.data) !== before;
        api.ready = true;
        if (forUser && fromAcct !== undefined) merged = forUser;
        // a sync from another tab saves only when it changed something, so two open tabs never ping-pong
        if (changed || why !== "sync") api.save();
        if (changed && why && typeof o.onChange === "function") { try { o.onChange(api.data, why); } catch (e) {} }
        return api;
      });
    }
    var first = sync(null);
    var c = cc();
    if (c && typeof c.onUser === "function") {
      var syncedFor = null;
      c.onUser(function (u) {
        api.user = u || null;
        // each account this page learns about (the player at load, or one who logs in now) has its copy merged in once
        if (!api.user) merged = null;
        if (api.user && api.user.id !== syncedFor) { syncedFor = api.user.id; first.then(function () { return sync("login"); }); }
        if (typeof o.onUser === "function") { try { o.onUser(api.user); } catch (e) {} }
      });
    }
    // another tab of this game saved: merge it in, so two open tabs never undo each other
    addEventListener("storage", function (e) { if (e.key && e.key === (o.legacyKey || "ccp:" + slot)) sync("sync"); });
    return first;
  }
  window.ccProgress = { open: open };
})();
