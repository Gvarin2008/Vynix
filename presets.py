"""Preset institutional datasets for demonstration and testing."""
from __future__ import annotations
from typing import Any, Dict
from models import Batch, Course, Faculty, Institution, Room, TimeConfig
def build_engineering_campus() -> Institution:
    tc = TimeConfig(
        days=["Mon", "Tue", "Wed", "Thu", "Fri"],
        slots=[
            {"index": 0, "label": "09:00 - 10:00"},
            {"index": 1, "label": "10:00 - 11:00"},
            {"index": 2, "label": "11:15 - 12:15"},
            {"index": 3, "label": "13:15 - 14:15"},
            {"index": 4, "label": "14:15 - 15:15"},
            {"index": 5, "label": "15:30 - 16:30"},
        ],
        break_after_slots=[2],
    )
    batches = {
        "b_cse2a": Batch("b_cse2a", "CSE-2A (Sem 4)", "Computer Science", 60, unavailable_slots=[(4, 5)]),
        "b_cse2b": Batch("b_cse2b", "CSE-2B (Sem 4)", "Computer Science", 58, unavailable_slots=[(4, 5)]),
        "b_cse3a": Batch("b_cse3a", "CSE-3A (Sem 6)", "Computer Science", 54, unavailable_slots=[(2, 5)]),
        "b_ece2a": Batch("b_ece2a", "ECE-2A (Sem 4)", "Electronics", 52, unavailable_slots=[(4, 5)]),
    }
    faculty = {
        "f_sharma": Faculty("f_sharma", "Dr. Anita Sharma", "CSE", max_hours_per_day=3, max_hours_per_week=12, unavailable_slots=[(0, 5), (4, 4)], preferred_slots=[(0, 1), (1, 1), (2, 1)]),
        "f_rao": Faculty("f_rao", "Prof. Vikram Rao", "CSE", max_hours_per_day=3, max_hours_per_week=12, unavailable_slots=[(2, 0)], preferred_slots=[(1, 0), (3, 0)]),
        "f_iyer": Faculty("f_iyer", "Dr. Meera Iyer", "CSE", max_hours_per_day=4, max_hours_per_week=12, unavailable_slots=[(3, 5)]),
        "f_kapoor": Faculty("f_kapoor", "Prof. Arjun Kapoor", "CSE", max_hours_per_day=3, max_hours_per_week=10, unavailable_slots=[(1, 5)]),
        "f_nair": Faculty("f_nair", "Dr. Priya Nair", "CSE", max_hours_per_day=4, max_hours_per_week=12, unavailable_slots=[(0, 0)]),
        "f_menon": Faculty("f_menon", "Dr. Karthik Menon", "ECE", max_hours_per_day=3, max_hours_per_week=10, unavailable_slots=[(4, 0)]),
        "f_gupta": Faculty("f_gupta", "Prof. Neha Gupta", "ECE", max_hours_per_day=3, max_hours_per_week=10, unavailable_slots=[(2, 4)]),
        "f_das": Faculty("f_das", "Dr. Sourav Das", "Math", max_hours_per_day=3, max_hours_per_week=12, unavailable_slots=[]),
    }
    rooms = {
        "r_lh101": Room("r_lh101", "LH-101", "Academic Block A", 70, "lecture"),
        "r_lh102": Room("r_lh102", "LH-102", "Academic Block A", 70, "lecture"),
        "r_lh103": Room("r_lh103", "LH-103", "Academic Block B", 60, "lecture"),
        "r_lh201": Room("r_lh201", "LH-201", "Academic Block B", 65, "lecture"),
        "r_lab1": Room("r_lab1", "CS-Lab-1", "Computing Center", 65, "lab"),
        "r_lab2": Room("r_lab2", "CS-Lab-2", "Computing Center", 65, "lab"),
        "r_sem1": Room("r_sem1", "Sem-301", "Innovation Wing", 60, "seminar"),
    }
    courses = {
        # CSE-2A
        "c_dsa_2a": Course("c_dsa_2a", "CS201", "Data Structures & Algos", "b_cse2a", "f_sharma", 3, 1, "lecture", color="#2563eb"),
        "c_os_2a": Course("c_os_2a", "CS202", "Operating Systems", "b_cse2a", "f_rao", 3, 1, "lecture", color="#7c3aed"),
        "c_dbms_2a": Course("c_dbms_2a", "CS203", "Database Systems", "b_cse2a", "f_iyer", 3, 1, "lecture", color="#0891b2"),
        "c_math_2a": Course("c_math_2a", "MA201", "Discrete Mathematics", "b_cse2a", "f_das", 3, 1, "lecture", color="#059669"),
        "c_dsalab_2a": Course("c_dsalab_2a", "CS211", "Algorithms Lab", "b_cse2a", "f_sharma", 1, 2, "lab", color="#d97706"),
        "c_dbmslab_2a": Course("c_dbmslab_2a", "CS213", "DBMS Practicum", "b_cse2a", "f_iyer", 1, 2, "lab", color="#db2777"),
        # CSE-2B
        "c_dsa_2b": Course("c_dsa_2b", "CS201", "Data Structures & Algos", "b_cse2b", "f_sharma", 3, 1, "lecture", color="#2563eb"),
        "c_os_2b": Course("c_os_2b", "CS202", "Operating Systems", "b_cse2b", "f_rao", 3, 1, "lecture", color="#7c3aed"),
        "c_dbms_2b": Course("c_dbms_2b", "CS203", "Database Systems", "b_cse2b", "f_iyer", 3, 1, "lecture", color="#0891b2"),
        "c_math_2b": Course("c_math_2b", "MA201", "Discrete Mathematics", "b_cse2b", "f_das", 3, 1, "lecture", color="#059669"),
        "c_oslab_2b": Course("c_oslab_2b", "CS212", "Systems Programming Lab", "b_cse2b", "f_rao", 1, 2, "lab", color="#d97706"),
        # CSE-3A
        "c_ml_3a": Course("c_ml_3a", "CS301", "Machine Learning", "b_cse3a", "f_nair", 3, 1, "lecture", color="#4f46e5"),
        "c_comp_3a": Course("c_comp_3a", "CS302", "Compiler Design", "b_cse3a", "f_kapoor", 3, 1, "lecture", color="#0d9488"),
        "c_cn_3a": Course("c_cn_3a", "CS303", "Computer Networks", "b_cse3a", "f_nair", 3, 1, "lecture", color="#dc2626"),
        "c_mllab_3a": Course("c_mllab_3a", "CS311", "ML Studio Lab", "b_cse3a", "f_nair", 1, 2, "lab", color="#ea580c"),
        "c_eth_3a": Course("c_eth_3a", "HS305", "AI Ethics Seminar", "b_cse3a", "f_kapoor", 2, 1, "seminar", color="#9333ea"),
        # ECE-2A
        "c_sig_2e": Course("c_sig_2e", "EC201", "Signals & Systems", "b_ece2a", "f_menon", 3, 1, "lecture", color="#0284c7"),
        "c_dig_2e": Course("c_dig_2e", "EC202", "Digital Logic Design", "b_ece2a", "f_gupta", 3, 1, "lecture", color="#65a30d"),
        "c_math_2e": Course("c_math_2e", "MA201", "Discrete Mathematics", "b_ece2a", "f_das", 3, 1, "lecture", color="#059669"),
        "c_diglab_2e": Course("c_diglab_2e", "EC212", "VLSI & Logic Lab", "b_ece2a", "f_gupta", 1, 2, "lab", color="#b45309"),
        "c_col_2e": Course("c_col_2e", "EC205", "Embedded Colloquium", "b_ece2a", "f_menon", 2, 1, "seminar", color="#be185d"),
    }
    return Institution(
        name="Apex Institute of Technology — Multi-Batch Schedule",
        time_config=tc,
        batches=batches,
        faculty=faculty,
        rooms=rooms,
        courses=courses,
    )
def build_tight_cascade_lab() -> Institution:
    tc = TimeConfig(
        days=["Mon", "Tue", "Wed", "Thu"],
        slots=[
            {"index": 0, "label": "09:00 - 10:00"},
            {"index": 1, "label": "10:00 - 11:00"},
            {"index": 2, "label": "11:15 - 12:15"},
            {"index": 3, "label": "13:15 - 14:15"},
        ],
        break_after_slots=[2],
    )
    batches = {
        "b_ai1": Batch("b_ai1", "AI-1", "AI & Data Science", 40),
        "b_ai2": Batch("b_ai2", "AI-2", "AI & Data Science", 40),
        "b_ds1": Batch("b_ds1", "DS-1", "AI & Data Science", 38),
    }
    faculty = {
        "f_alan": Faculty("f_alan", "Dr. Alan Verma", "AI", max_hours_per_day=3, max_hours_per_week=10),
        "f_bela": Faculty("f_bela", "Prof. Bela Roy", "AI", max_hours_per_day=3, max_hours_per_week=10),
        "f_chen": Faculty("f_chen", "Dr. Wei Chen", "DS", max_hours_per_day=3, max_hours_per_week=10),
        "f_devi": Faculty("f_devi", "Prof. Devi Sen", "Math", max_hours_per_day=3, max_hours_per_week=10),
    }
    rooms = {
        "r_101": Room("r_101", "Room-101", "Core Block", 45, "lecture"),
        "r_102": Room("r_102", "Room-102", "Core Block", 45, "lecture"),
        "r_lab": Room("r_lab", "AI-Lab", "Core Block", 45, "lab"),
    }
    courses = {
        "c_ai1_opt": Course("c_ai1_opt", "AI101", "Convex Optimization", "b_ai1", "f_alan", 3, 1, "lecture", color="#2563eb"),
        "c_ai1_stat": Course("c_ai1_stat", "DS102", "Statistical Inference", "b_ai1", "f_devi", 3, 1, "lecture", color="#059669"),
        "c_ai1_lab": Course("c_ai1_lab", "AI111", "Neural Nets Lab", "b_ai1", "f_bela", 1, 2, "lab", color="#d97706"),
        "c_ai2_opt": Course("c_ai2_opt", "AI101", "Convex Optimization", "b_ai2", "f_alan", 3, 1, "lecture", color="#2563eb"),
        "c_ai2_nlp": Course("c_ai2_nlp", "AI103", "NLP Foundations", "b_ai2", "f_bela", 3, 1, "lecture", color="#7c3aed"),
        "c_ai2_lab": Course("c_ai2_lab", "AI112", "NLP Lab", "b_ai2", "f_chen", 1, 2, "lab", color="#db2777"),
        "c_ds1_ml": Course("c_ds1_ml", "DS101", "Applied ML", "b_ds1", "f_chen", 3, 1, "lecture", color="#dc2626"),
        "c_ds1_stat": Course("c_ds1_stat", "DS102", "Statistical Inference", "b_ds1", "f_devi", 3, 1, "lecture", color="#059669"),
        "c_ds1_lab": Course("c_ds1_lab", "DS111", "Big Data Lab", "b_ds1", "f_alan", 1, 2, "lab", color="#0891b2"),
    }
    return Institution(
        name="Tight Constraint Cascade Benchmark",
        time_config=tc,
        batches=batches,
        faculty=faculty,
        rooms=rooms,
        courses=courses,
    )
PRESETS: Dict[str, Dict[str, Any]] = {
    "engineering_campus": {
        "id": "engineering_campus",
        "name": "Engineering Campus (4 Batches, 21 Courses)",
        "description": "Multi-department schedule with 2-hour labs, lunch break boundaries, room capacities, and faculty load caps.",
        "builder": build_engineering_campus,
    },
    "tight_cascade_lab": {
        "id": "tight_cascade_lab",
        "name": "Tight Cascade Benchmark (3 Batches, 2 Rooms + 1 Lab)",
        "description": "High-density schedule designed to showcase 1-hop and 2-hop cascade swaps when resources go offline.",
        "builder": build_tight_cascade_lab,
    },
}