"""Automated backend test suite for hyperlocal-os (stdlib unittest + FastAPI TestClient)."""

from __future__ import annotations

import base64
import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

from main import app
from seed_global_demo import reset_and_seed


class HyperlocalOSTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        reset_and_seed()
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        reset_and_seed()

    def test_health_and_regions(self) -> None:
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

        reg = self.client.get("/api/regions").json()["regions"]
        self.assertEqual(set(reg.keys()), {"US", "SA", "IN", "GB", "EU", "AE"})

    def test_multi_item_batch_voice_command(self) -> None:
        r = self.client.post(
            "/api/voice/command",
            json={
                "transcript": "Add 5kg rice at 50, 2L milk at 12, and 1kg sugar at 8",
                "shop_id": 6,
            },
        )
        self.assertEqual(r.status_code, 200, r.text)
        data = r.json()
        self.assertEqual(data["intent"], "add_items_batch")
        self.assertEqual(data["result"]["count"], 3)

    def test_otp_jwt_auth_flow(self) -> None:
        req = self.client.post("/api/auth/request-otp", json={"phone": "+966-50-111-2201"})
        self.assertEqual(req.status_code, 200, req.text)
        otp = req.json()["demo_otp"]

        ver = self.client.post(
            "/api/auth/verify-otp",
            json={"phone": "+966-50-111-2201", "otp": otp},
        )
        self.assertEqual(ver.status_code, 200, ver.text)
        token = ver.json()["access_token"]

        me = self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(me.status_code, 200, me.text)
        self.assertEqual(me.json()["user"]["role"], "merchant")

    def test_zatca_phase1_and_india_gst_compliance(self) -> None:
        # Order 1 is Riyadh (SA) -> ZATCA Phase-1 TLV Base64
        sa_inv = self.client.get("/api/compliance/invoice/1")
        self.assertEqual(sa_inv.status_code, 200, sa_inv.text)
        inv1 = sa_inv.json()["invoice"]
        self.assertIn("zatca_phase1_tlv_base64", inv1)
        decoded = base64.b64decode(inv1["zatca_phase1_tlv_base64"])
        self.assertEqual(decoded[0], 1)  # Tag 1: Seller Name

        # Order 3 is Mumbai (IN) -> GST CGST + SGST split
        in_inv = self.client.get("/api/compliance/invoice/3")
        self.assertEqual(in_inv.status_code, 200, in_inv.text)
        inv3 = in_inv.json()["invoice"]
        self.assertIn("gst_breakdown", inv3)
        self.assertAlmostEqual(
            inv3["gst_breakdown"]["cgst_amount"] + inv3["gst_breakdown"]["sgst_amount"],
            inv3["tax_amount"],
            places=2,
        )

    def test_demand_alerts_and_websocket(self) -> None:
        alerts = self.client.get("/api/merchant/demand-alerts/1")
        self.assertEqual(alerts.status_code, 200)
        self.assertGreaterEqual(len(alerts.json()["alerts"]), 1)

        with self.client.websocket_connect("/ws/events") as ws:
            hello = ws.receive_json()
            self.assertEqual(hello["type"], "connected")

    def test_v2_voice_snooze_pickup_pin_and_admin_rbac(self) -> None:
        # 1. Voice Snooze marks item unavailable
        sn = self.client.post(
            "/api/voice/command",
            json={"transcript": "Almarai milk khatam ho gaya", "shop_id": 1},
        )
        self.assertEqual(sn.status_code, 200, sn.text)
        self.assertEqual(sn.json()["intent"], "snooze_item")
        self.assertFalse(sn.json()["result"]["is_available"])

        # 2. 1-tap restore catalog item availability
        res_cat = self.client.patch("/api/catalog/1/1", json={"is_available": True})
        self.assertEqual(res_cat.status_code, 200)
        self.assertTrue(res_cat.json()["item"]["is_available"])

        # 3. Self-pickup order has 0 delivery fee + 4-digit Pickup PIN & Delivery OTP
        ord_res = self.client.post(
            "/api/orders",
            json={
                "customer_id": 4,
                "shop_id": 1,
                "items": [{"catalog_item_id": 1, "qty": 1}],
                "fulfillment_mode": "self_pickup",
                "substitution_preference": "auto_replace",
            },
        )
        self.assertEqual(ord_res.status_code, 201, ord_res.text)
        order = ord_res.json()["order"]
        self.assertEqual(order["delivery_fee"], 0.0)
        self.assertEqual(len(order["pickup_pin"]), 4)
        self.assertEqual(len(order["delivery_otp"]), 4)

        # Wrong PIN rejected; right PIN accepted
        bad_pin = self.client.patch(
            f"/api/orders/{order['id']}",
            json={"status": "out_for_delivery", "verify_pickup_pin": "0000"},
        )
        self.assertEqual(bad_pin.status_code, 400)
        ok_pin = self.client.patch(
            f"/api/orders/{order['id']}",
            json={"status": "out_for_delivery", "verify_pickup_pin": order["pickup_pin"]},
        )
        self.assertEqual(ok_pin.status_code, 200)

        # 4. RBAC blocks customer JWT on Admin KYC verify, allows Admin JWT
        cust_tok = self.client.post(
            "/api/auth/demo-login", json={"role": "customer", "region_code": "SA"}
        ).json()["access_token"]
        admin_tok = self.client.post(
            "/api/auth/demo-login", json={"role": "admin", "region_code": "SA"}
        ).json()["access_token"]

        blocked = self.client.patch(
            "/api/admin/shops/7/verify",
            json={"verification_status": "verified"},
            headers={"Authorization": f"Bearer {cust_tok}"},
        )
        self.assertEqual(blocked.status_code, 403)
        allowed = self.client.patch(
            "/api/admin/shops/7/verify",
            json={"verification_status": "verified"},
            headers={"Authorization": f"Bearer {admin_tok}"},
        )
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.json()["shop"]["verification_status"], "verified")

    def test_v3_self_register_distance_rider_reassign_and_settlement(self) -> None:
        # Point 1: Merchant self-registers -> creates pending shop
        reg = self.client.post(
            "/api/merchants/register",
            json={
                "owner_name": "Salman Al-Dosari",
                "phone": "+966-55-999-1234",
                "shop_name": "Diriyah Honey & Dates",
                "category": "Grocery",
                "region_code": "SA",
                "city": "Riyadh",
                "address_line": "Diriyah Gate Blvd 12",
                "license_number": "CR-1010777888",
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        self.assertEqual(reg.json()["shop"]["verification_status"], "pending")

        # Point 2: Rich product metadata (brand, mfg_date, expiry_date, description)
        new_shop_id = reg.json()["shop"]["id"]
        cat = self.client.post(
            f"/api/catalog/{new_shop_id}",
            json={
                "name": "Sidr Mountain Honey 500g",
                "price": 120.0,
                "unit": "jar",
                "brand_manufacturer": "Asir Apiaries",
                "mfg_date": "2026-10-01",
                "expiry_date": "2028-10-01",
                "country_of_origin": "Saudi Arabia",
                "description": "Raw unheated Sidr honey.",
            },
        )
        self.assertEqual(cat.status_code, 201)
        self.assertEqual(cat.json()["item"]["expiry_date"], "2028-10-01")

        # Point 3: Real Haversine distance & Cross-shop item search
        near = self.client.get("/api/shops", params={"region_code": "SA", "lat": 24.7120, "lng": 46.6750})
        self.assertEqual(near.status_code, 200)
        self.assertIsNotNone(near.json()["shops"][0]["distance_from_customer"])

        cross = self.client.get("/api/search/items", params={"q": "Dates", "region_code": "SA", "lat": 24.7120, "lng": 46.6750})
        self.assertEqual(cross.status_code, 200)
        self.assertGreaterEqual(cross.json()["count"], 1)

        # Point 4 & 5: Order -> Online Paid -> Merchant Ready -> Auto-Assign Rider 1 -> Reject -> Auto-Reassign Rider 2 -> Accept -> Live GPS -> Deliver
        o = self.client.post(
            "/api/orders",
            json={
                "customer_id": 4,
                "shop_id": 1,
                "items": [{"catalog_item_id": 2, "qty": 1}],
                "customer_lat": 24.7200,
                "customer_lng": 46.6800,
                "payment_method": "mada_card",
                "fulfillment_mode": "platform_rider",
            },
        ).json()["order"]
        self.assertEqual(o["payment_status"], "paid_online")
        self.assertGreater(o["merchant_payout"], 0)
        self.assertEqual(o["customer_name"], "Noura Al-Qahtani")

        ready = self.client.patch(f"/api/orders/{o['id']}", json={"status": "ready_for_pickup"}).json()["order"]
        first_rider = ready["rider_id"]
        self.assertIsNotNone(first_rider)
        self.assertEqual(ready["rider_offer_status"], "offered")

        # First rider rejects -> automatically reassigned to 2nd Riyadh rider!
        rej = self.client.post(
            f"/api/orders/{o['id']}/rider-action",
            json={"action": "reject", "rider_id": first_rider},
        ).json()["order"]
        second_rider = rej["rider_id"]
        self.assertIsNotNone(second_rider)
        self.assertNotEqual(second_rider, first_rider)

        # Second rider accepts + updates live GPS checkpoint
        acc = self.client.post(
            f"/api/orders/{o['id']}/rider-action",
            json={"action": "accept", "rider_id": second_rider},
        ).json()["order"]
        self.assertEqual(acc["rider_offer_status"], "accepted")
        self.assertIsNotNone(acc["rider_phone"])

        loc = self.client.post(
            f"/api/orders/{o['id']}/rider-action",
            json={"action": "update_location", "lat": 24.7160, "lng": 46.6770, "checkpoint": "Arrived at Shop"},
        ).json()["order"]
        self.assertEqual(loc["rider_checkpoint"], "Arrived at Shop")


if __name__ == "__main__":
    unittest.main()
