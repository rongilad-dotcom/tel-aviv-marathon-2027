import json
import unittest
from datetime import date

from nacl.exceptions import CryptoError
from nacl.public import PrivateKey, SealedBox

import review


class ReportTests(unittest.TestCase):
    def test_selected_fields_only_and_independent_gaps(self):
        day = date(2026, 12, 6)
        run = dict(activityType={"typeKey": "running"}, startTimeLocal=f"{day} 12:34:56",
                   activityName="excluded", distance=3000, duration=950, anaerobicTrainingEffect=0,
                   coordinates="excluded", description="excluded")

        def get(path):
            if path.startswith(review.ACTIVITIES):
                return [dict(run, activityId=i) for i in (1, 2)] + [
                    dict(run, activityId=3, activityType={"typeKey": "pilates"})]
            if path.startswith("/hrv-service/"):
                return {"hrvSummaries": [{"calendarDate": str(day), "status": "excluded", "lastNightAvg": 60}]}
            raise review.Problem("HTTP 503")

        report = review.collect(get, day)
        self.assertNotIn("excluded", json.dumps(report))
        self.assertNotIn("12:34:56", json.dumps(report))
        self.assertEqual(report["gaps"]["sleep"], "HTTP 503")
        self.assertEqual(report["data"]["hrv"][str(day)]["night"], 60)
        activities = report["data"]["activities"]
        self.assertEqual(activities["pilates"], [str(day)])
        self.assertEqual([run["anaerobic"] for run in activities["runs"]], [0, 0])
        self.assertNotIn("activityId", activities["runs"][0])
        with self.assertRaises(review.Problem):
            review.activities(lambda _: [dict(run, activityId=1), dict(run, activityId="1")], day, day)

    def test_only_recipient_can_open_fixed_size_report(self):
        key = PrivateKey.generate()
        sample = {"data": {"example": [1, 2, 3]}}
        message = review.seal(sample, key.public_key)
        self.assertEqual(len(message), len(review.seal({}, key.public_key)))
        self.assertEqual(json.loads(SealedBox(key).decrypt(message)), sample)
        with self.assertRaises(CryptoError):
            SealedBox(PrivateKey.generate()).decrypt(message)
        with self.assertRaises(CryptoError):
            SealedBox(key).decrypt(message[:-1] + bytes([message[-1] ^ 1]))
        with self.assertRaises(review.Problem):
            review.seal({"example": "a" * 32768}, key.public_key)
