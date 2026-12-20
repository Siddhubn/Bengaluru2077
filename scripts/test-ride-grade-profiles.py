#!/usr/bin/env python3
"""Dependency-free grade-profile topology regressions."""
from collections import Counter
import math
from pathlib import Path
import runpy
import unittest

GRADE=runpy.run_path(str(Path(__file__).with_name("ride-grade-profiles.py")))

def row(wid, points, nodes, level=0, direction=0, motor=True):
    r=[wid,"primary",8,direction,0,"",0,"","", "",level,0,0,points,nodes]
    return r+[{"motor":motor,"tag":"yes"}] if level else r

def fixture(level=1, third=120, third_surface=True, third_direction=0):
    # The three portal road stubs are flat; the source intersection is elevated.
    a,j,b,c=(0,0),(120,0),(240,0),(120,third)
    roads=[row(1,[(-10,0),a],[101,11]), row(2,[b,(250,0)],[12,102])]
    if third_surface:
        roads.append(row(3,[(120,third+10),c],[103,13],direction=third_direction))
    center0=(60,0); center1=(180,0); center2=(120,third/2)
    grade=[row(4,[a,center0,j],[11,0,14],level),
           row(5,[j,center1,b],[14,0,12],level),
           row(6,[c,center2,j],[13,0,14],level)]
    return {"roads":roads,"structures":grade}

class GradeProfiles(unittest.TestCase):
    def result(self, cell):
        stats=Counter()
        starts=GRADE["grade_profiles"]({"tile":cell},stats)
        return starts,stats

    def test_three_correct_source_portals_branch(self):
        cell=fixture()
        starts,stats=self.result(cell)
        self.assertEqual({s["nodeId"] for s in starts},{11,12,13})
        self.assertEqual(stats["rideableGradeBranchedCorridors"],1)
        heights={}; peaks=[]
        for r in cell["structures"]:
            self.assertEqual(len(r[16]),len(r[13]))
            peaks.extend(r[16])
            for n,h in zip(r[14],r[16]):
                if n:
                    self.assertEqual(heights.setdefault(n,h),h)
            for a,b,h0,h1 in zip(r[13],r[13][1:],r[16],r[16][1:]):
                self.assertLessEqual(abs(h1-h0)/math.dist(a,b),.1004)
        self.assertAlmostEqual(heights[14],5.35)
        self.assertEqual([heights[n] for n in (11,12,13)],[0,0,0])

    def test_different_source_id_at_same_position_is_not_portal(self):
        cell=fixture()
        cell["roads"][2][14][-1]=99999
        starts,stats=self.result(cell)
        self.assertEqual(starts,[])
        self.assertEqual(stats["gradeVisualBranchMissingPortals"],1)
        self.assertTrue(all(len(r)==16 for r in cell["structures"]))

    def test_reversed_portal_does_not_spawn_wrong_way(self):
        cell=fixture(third_direction=-1)
        starts,stats=self.result(cell)
        self.assertEqual({s["nodeId"] for s in starts},{11,12})
        self.assertEqual(stats["rideableGradeBranchedCorridors"],1)

    def test_one_way_dead_end_does_not_turn_into_ramp(self):
        cell=fixture(third_direction=1)
        cell["structures"][2][3]=-1 # Also points into C, so no continuous legal way via C.
        starts,stats=self.result(cell)
        self.assertEqual(starts,[])
        self.assertEqual(stats["gradeVisualBlockedBranchDirection"],1)

    def test_tunnel_profile_and_short_branch_guard(self):
        cell=fixture(level=-1)
        starts,stats=self.result(cell)
        self.assertEqual(stats["rideableGradeBranchedCorridors"],1)
        self.assertTrue(all(h <= 0 for r in cell["structures"] for h in r[16]))
        self.assertEqual(min(h for r in cell["structures"] for h in r[16]),-4.65)
        cell=fixture(third=18)
        starts,stats=self.result(cell)
        self.assertEqual(starts,[])
        self.assertEqual(stats["gradeVisualShortBranchRamp"],1)

    def test_existing_simple_corridor_keeps_endpoint_baseline(self):
        cell=fixture()
        cell["structures"].pop()
        starts,stats=self.result(cell)
        self.assertEqual(stats["rideableGradeCorridors"],1)
        self.assertEqual(stats["rideableGradeBranchedCorridors"],0)
        self.assertEqual(cell["structures"][0][16][::2],[0,5.35])
        self.assertEqual(cell["structures"][1][16][::2],[5.35,0])

if __name__=="__main__":
    unittest.main()
