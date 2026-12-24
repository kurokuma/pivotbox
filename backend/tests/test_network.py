import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Indicator
from app.schemas import IndicatorCreate
from app.services.indicator_service import create_indicator
from app.services.network_service import MAX_BRIDGE_TAG_USAGE, build_network
from app.services.relationship_builder import create_manual_relation
from app.services.tag_service import build_tag_network


class NetworkTests(unittest.TestCase):
    """url(tag-a) -embedded- domain(tag-b) -manual- hash(tag-b, tag-c) -manual- ip(tag-b, tag-c)"""

    def setUp(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        self.db = Session(engine, autoflush=False)
        self.addCleanup(self.db.close)

        self.url = self.save("https://example.test/a", "tag-a")
        self.domain = self.save("example.test", "tag-b")
        self.hash = self.link(self.domain, "a1" * 32, "tag-c")
        self.ip = self.link(self.hash, "192.0.2.10")

    def save(self, value, *tags):
        return create_indicator(self.db, IndicatorCreate(raw_value=value, tags=list(tags))).id

    def link(self, source_id, value, *tags):
        return create_manual_relation(self.db, self.db.get(Indicator, source_id), value, list(tags)).id

    def depths(self, network):
        return {node.id: node.depth for node in network.nodes}

    def test_each_step_reaches_one_relation_further(self):
        expected = {self.url: 0}
        for depth, reached in ((1, self.domain), (2, self.hash), (3, self.ip)):
            expected[reached] = depth
            with self.subTest(depth=depth):
                network = build_network(self.db, [self.url], depth=depth)
                self.assertEqual(self.depths(network), expected)
                self.assertEqual(len(network.edges), depth)
                self.assertFalse(network.truncated)

    def test_tag_network_can_leave_the_tag(self):
        self.assertEqual(self.depths(build_tag_network(self.db, "tag-a")), {self.url: 0})
        network = build_tag_network(self.db, "TAG-A", depth=2)
        self.assertEqual(self.depths(network), {self.url: 0, self.domain: 1, self.hash: 2})
        self.assertEqual([edge.relation_types for edge in network.edges], [["embedded"], ["manual"]])

    def test_cycle_terminates(self):
        self.link(self.ip, "https://example.test/a")
        self.assertEqual(self.depths(build_network(self.db, [self.url], depth=3))[self.ip], 1)

    def test_node_limit_is_reported(self):
        network = build_network(self.db, [self.url], depth=3, max_nodes=2)
        self.assertEqual(self.depths(network), {self.url: 0, self.domain: 1})
        self.assertTrue(network.truncated)

    def test_shared_tags_are_followed_only_when_requested(self):
        other = self.save("198.51.100.7", "tag-c")
        self.assertNotIn(other, self.depths(build_network(self.db, [self.hash], depth=3)))

        network = build_network(self.db, [self.hash], depth=1, via_tags=True)
        self.assertEqual(self.depths(network)[other], 1)
        self.assertIn("tag-c", network.bridge_tags)

    def test_generic_tags_are_not_followed(self):
        first = self.save("198.51.100.0", "generic")
        for index in range(1, MAX_BRIDGE_TAG_USAGE + 1):
            self.save(f"198.51.100.{index}", "generic")
        network = build_network(self.db, [first], depth=3, via_tags=True)
        self.assertEqual(self.depths(network), {first: 0})
        self.assertEqual(network.bridge_tags, [])
