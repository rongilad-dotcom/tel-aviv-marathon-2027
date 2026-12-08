import assert from "node:assert/strict";
import test from "node:test";
import {fetchActivities, summarize} from "./refresh.mjs";

test("only planned Pilates dates survive pagination; runs keep their own totals",async t => {
  const activity = (typeKey,activityName,startTimeLocal) => ({activityType:{typeKey},activityName,startTimeLocal});
  const run = {...activity("running","Run","2026-12-06 07:00:00"),distance:5000,duration:1500};
  const morning = activity("pilates","Class","2026-12-06 06:35:00");
  const pages = [
    Array(100).fill(morning),
    [run,activity("strength_training","שיעור פילאטיס","2026-12-09 23:59:00"),
      activity("other","Reformer Pilates","2026-12-13T14:00:00"),
      activity("yoga","Yoga","2026-12-16 09:00:00"),
      activity("pilates","Class","2026-12-08 09:00:00"),
      activity("pilates","Class","2026-12-20 09:00:00")]
  ];
  t.mock.method(globalThis,"fetch",async (url,{method}) => method === "POST"
    ? new Response("mock.token.only")
    : Response.json(pages[Number(new URL(url).searchParams.get("start"))/100]));
  const {runs,pilates} = await fetchActivities("test","2026-12-06","2026-12-16",Date.now()+5000);
  assert.deepEqual(pilates,["2026-12-06","2026-12-09","2026-12-13"]);
  assert.deepEqual(summarize(runs,"2026-12-16"),{"2026-12-06":{km:5,sec:1500,runs:1}});
});

test("a partial Garmin response is not a negative attendance result",async t => {
  t.mock.method(globalThis,"fetch",async (url,{method}) => method === "POST"
    ? new Response("mock.token.only")
    : new URL(url).searchParams.get("start") === "0"
      ? Response.json(Array(100).fill({activityType:{typeKey:"other"}}))
      : new Response(null,{status:403}));
  await assert.rejects(fetchActivities("test","2026-12-06","2026-12-09",Date.now()+5000),/HTTP 403/);
});
