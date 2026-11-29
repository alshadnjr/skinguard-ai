import os
import docx
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls

def build_report():
    doc = docx.Document()

    # Base margins: 1 inch on all sides
    for sec in doc.sections:
        sec.top_margin = Inches(1.0)
        sec.bottom_margin = Inches(1.0)
        sec.left_margin = Inches(1.0)
        sec.right_margin = Inches(1.0)

    # Styles
    style = doc.styles['Normal']
    font = style.font
    font.name = 'Calibri'
    font.size = Pt(11)
    font.color.rgb = RGBColor(0x24, 0x21, 0x3A)
    style.paragraph_format.line_spacing = 1.2
    style.paragraph_format.space_after = Pt(6)

    # Header and Footer
    sec = doc.sections[0]
    header = sec.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hrun = hp.add_run("MelodyMap | Graph-Based Recommendation System — Project & Build Guide")
    hrun.font.name = 'Calibri'
    hrun.font.size = Pt(8.5)
    hrun.italic = True
    hrun.font.color.rgb = RGBColor(0x80, 0x64, 0xB5)

    footer = sec.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    frun = fp.add_run("Page ")
    frun.font.size = Pt(9)
    frun.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
    fp._p.append(parse_xml(r'<w:fldSimple xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:instr="PAGE"/>'))

    # Helper functions
    def add_title(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(4)
        run = p.add_run(text)
        run.bold = True
        run.font.name = 'Calibri'
        run.font.size = Pt(24)
        run.font.color.rgb = RGBColor(0x4C, 0x1D, 0x95) # Deep violet
        return p

    def add_subtitle(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(18)
        run = p.add_run(text)
        run.font.name = 'Calibri'
        run.font.size = Pt(13)
        run.font.color.rgb = RGBColor(0x7C, 0x3A, 0xED) # Purple
        return p

    def add_h1(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(16)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.bold = True
        run.font.name = 'Calibri'
        run.font.size = Pt(16)
        run.font.color.rgb = RGBColor(0x4C, 0x1D, 0x95)
        # Add light bottom border
        p._p.append(parse_xml(r'<w:pBdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:bottom w:val="single" w:sz="8" w:space="2" w:color="DDD6FE"/></w:pBdr>'))
        return p

    def add_h2(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.bold = True
        run.font.name = 'Calibri'
        run.font.size = Pt(13)
        run.font.color.rgb = RGBColor(0x6D, 0x28, 0xD9)
        return p

    def add_h3(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.bold = True
        run.italic = True
        run.font.name = 'Calibri'
        run.font.size = Pt(11)
        run.font.color.rgb = RGBColor(0x37, 0x41, 0x51)
        return p

    def add_body(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(5)
        run = p.add_run(text)
        run.font.name = 'Calibri'
        run.font.size = Pt(11)
        return p

    def add_bullet(bold_prefix, text):
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_before = Pt(1)
        p.paragraph_format.space_after = Pt(3)
        r_pre = p.add_run(bold_prefix)
        r_pre.bold = True
        r_pre.font.name = 'Calibri'
        r_pre.font.color.rgb = RGBColor(0x4C, 0x1D, 0x95)
        r_body = p.add_run(text)
        r_body.font.name = 'Calibri'
        return p

    def add_numbered(num_str, bold_prefix, text):
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Inches(0.25)
        p.paragraph_format.first_line_indent = Inches(-0.25)
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(4)
        r_num = p.add_run(num_str + " ")
        r_num.bold = True
        r_num.font.color.rgb = RGBColor(0x6D, 0x28, 0xD9)
        r_pre = p.add_run(bold_prefix)
        r_pre.bold = True
        r_body = p.add_run(text)
        return p

    def add_callout(text, title="KEY TAKEAWAY"):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(8)
        p.paragraph_format.left_indent = Inches(0.2)
        p.paragraph_format.right_indent = Inches(0.2)
        # Left accent border
        p._p.append(parse_xml(r'''
            <w:pBdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:left w:val="single" w:sz="24" w:space="8" w:color="805AD5"/>
            </w:pBdr>
        '''))
        r_t = p.add_run(title + ": ")
        r_t.bold = True
        r_t.font.name = 'Calibri'
        r_t.font.size = Pt(10.5)
        r_t.font.color.rgb = RGBColor(0x6D, 0x28, 0xD9)
        r_b = p.add_run(text)
        r_b.italic = True
        r_b.font.name = 'Calibri'
        r_b.font.size = Pt(10.5)
        r_b.font.color.rgb = RGBColor(0x37, 0x41, 0x51)
        return p

    def add_code_block(code_text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(4)
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.left_indent = Inches(0.3)
        p.paragraph_format.right_indent = Inches(0.3)
        # Shading
        pPr = p._p.get_or_add_pPr()
        pPr.append(parse_xml(r'<w:shd xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:fill="F8FAFC"/>'))
        p._p.append(parse_xml(r'''
            <w:pBdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:top w:val="single" w:sz="4" w:space="4" w:color="E2E8F0"/>
                <w:left w:val="single" w:sz="12" w:space="6" w:color="CBD5E1"/>
                <w:bottom w:val="single" w:sz="4" w:space="4" w:color="E2E8F0"/>
                <w:right w:val="single" w:sz="4" w:space="4" w:color="E2E8F0"/>
            </w:pBdr>
        '''))
        run = p.add_run(code_text)
        run.font.name = 'Consolas'
        run.font.size = Pt(9.5)
        run.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)
        return p

    def style_table(table, col_widths, hdr_bg="EDE9FE"):
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        tblPr = table._tbl.tblPr
        tblPr.append(parse_xml(r'''
            <w:tblBorders xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
                <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
                <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
                <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
                <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
                <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
            </w:tblBorders>
        '''))
        for r_i, row in enumerate(table.rows):
            for c_i, cell in enumerate(row.cells):
                cell.width = col_widths[c_i]
                if r_i == 0:
                    tcPr = cell._tc.get_or_add_tcPr()
                    tcPr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hdr_bg}"/>'))
                    for p in cell.paragraphs:
                        for run in p.runs:
                            run.font.name = 'Calibri'
                            run.font.size = Pt(9.5)
                            run.bold = True
                            run.font.color.rgb = RGBColor(0x4C, 0x1D, 0x95)
                else:
                    for p in cell.paragraphs:
                        for run in p.runs:
                            run.font.name = 'Calibri'
                            run.font.size = Pt(9.0)

    # ---------------------------------------------------------------------------
    # DOCUMENT HEADER
    # ---------------------------------------------------------------------------
    add_title("MelodyMap: Graph-Based Recommendation System")
    add_subtitle("Complete Project Architecture, Theoretical Foundations & End-to-End Build Guide")

    add_body(
        "This report provides a clear, comprehensive, and beginner-friendly walkthrough of the MelodyMap project. "
        "It explains what the project does, the core graph theory principles powering it, how every line of code fits together, "
        "and a step-by-step tutorial on how to construct the entire application from absolute scratch."
    )

    # ---------------------------------------------------------------------------
    # 1. WHAT IS THE PROJECT?
    # ---------------------------------------------------------------------------
    add_h1("1. What is the Project?")
    add_body(
        "MelodyMap is an interactive, web-based music discovery platform that suggests new songs to listeners by analyzing "
        "relationships in a network. Unlike simplistic systems that only recommend whatever is universally popular, "
        "MelodyMap models the music streaming universe as a mathematical network known as a Bipartite Graph."
    )
    add_body(
        "In plain words, MelodyMap works like a digital community of music lovers:\n"
        "1. It looks at the songs you have listened to or liked.\n"
        "2. It scans the network to find other listeners who share your musical tastes.\n"
        "3. It inspects what those similar listeners enjoy that you haven't heard yet.\n"
        "4. It intelligently ranks those undiscovered tracks and serves them to you as personalized recommendations."
    )

    add_callout(
        "MelodyMap answers the fundamental recommendation question: 'If Alice and Bob both love Song A and Song B, "
        "and Bob also loves Song C, shouldn't Alice probably enjoy Song C as well?'",
        "THE INTUITIVE GOAL"
    )

    add_h2("1.1 Core Objectives of the System")
    add_bullet("Demystify Recommendation Algorithms: ", "Give users a visual, transparent window into why specific songs are recommended instead of hiding decisions behind a 'black-box' neural network.")
    add_bullet("Leverage Graph Theory: ", "Model user-item interactions as nodes and edges in a Bipartite Graph, demonstrating how network connections reveal hidden patterns.")
    add_bullet("Multi-Signal Scoring: ", "Differentiate between passive engagement ('Listen') and strong preference ('Like') to provide highly calibrated recommendations.")
    add_bullet("Provide an Editorial-Grade UI: ", "Present insights through a modern, Pinterest-inspired blush and lavender interface featuring five distinct functional views.")

    # ---------------------------------------------------------------------------
    # 2. CORE CONCEPTS EXPLAINED IN SIMPLE TERMS
    # ---------------------------------------------------------------------------
    add_h1("2. Core Concepts Explained in Simple Terms")
    add_body(
        "To understand how MelodyMap works under the hood, you only need to understand four simple concepts from computer science and mathematics:"
    )

    add_h2("Concept 1: What is a Graph?")
    add_body(
        "In computer science, a graph is not a bar chart or pie chart. A graph is a network composed of two fundamental building blocks:\n"
        "• Vertices (or Nodes): The entities or objects in the system (e.g., people, cities, websites, songs).\n"
        "• Edges (or Links): The connections between pairs of nodes representing a relationship (e.g., friendship, road, hyperlink, listening to a track)."
    )

    add_h2("Concept 2: What is a Bipartite Graph?")
    add_body(
        "A bipartite graph is a special kind of network where the nodes are divided into two completely separate teams (sets):\n"
        "• Set 1 (Users): Representing the listeners (e.g., U01, U02, U03).\n"
        "• Set 2 (Items): Representing the content (e.g., Song_A, Song_B, Song_C).\n\n"
        "Crucial Rule: Edges ONLY connect a node from Set 1 to a node from Set 2. Users never connect directly to other users, "
        "and songs never connect directly to songs. A connection only exists when a user interacts with a song!"
    )

    add_h2("Concept 3: Collaborative Filtering via Graph Paths")
    add_body(
        "How do we know two users are similar if there are no direct edges between them? We look at 2-hop paths!\n"
        "If User 1 is connected to Song A, and Song A is connected to User 2, then User 1 and User 2 share a common interest. "
        "By extending this path to 3 hops (User 1 → Song A → User 2 → Song C), the system discovers that Song C is a prime recommendation for User 1!"
    )

    add_h2("Concept 4: Jaccard Similarity (Measuring Common Taste)")
    add_body(
        "Suppose Alice has listened to {Song A, Song B} and Bob has listened to {Song A, Song B, Song C}. How similar are they?\n"
        "We use the Jaccard Similarity Coefficient, which is the size of their intersection (shared songs) divided by the size of their union (total unique songs across both):\n\n"
        "Jaccard(Alice, Bob) = |Intersection| / |Union| = |{Song A, Song B}| / |{Song A, Song B, Song C}| = 2 / 3 = 0.67 (or 67% similar).\n\n"
        "If Charlie only shares 1 song with Alice out of 5 total unique songs, Jaccard(Alice, Charlie) = 1 / 5 = 0.20 (20% similar). "
        "Bob's recommendations will naturally carry more weight than Charlie's!"
    )

    add_h2("Concept 5: Weighted Interactions (Likes vs. Listens)")
    add_body(
        "Not all interactions carry equal weight. A user might passively stream a track in the background once, but explicitly clicking 'Like' "
        "indicates active enthusiasm. MelodyMap assigns calibrated weights to interaction types:\n"
        "• Like = 2.0x weight (strong positive preference)\n"
        "• Listen = 1.0x weight (standard engagement)"
    )

    # ---------------------------------------------------------------------------
    # 3. SYSTEM ARCHITECTURE & TECHNOLOGY STACK
    # ---------------------------------------------------------------------------
    add_h1("3. System Architecture & Technology Stack")
    add_body(
        "The MelodyMap architecture is cleanly divided into data storage, graph modeling, recommendation logic, and presentation tiers:"
    )

    # Table of Tech Stack
    t_stack = doc.add_table(rows=6, cols=3)
    t_stack.rows[0].cells[0].paragraphs[0].add_run("TECHNOLOGY").bold = True
    t_stack.rows[0].cells[1].paragraphs[0].add_run("ROLE IN THE PROJECT").bold = True
    t_stack.rows[0].cells[2].paragraphs[0].add_run("WHY WE CHOSE IT").bold = True
    stack_data = [
        ("Python 3.12+", "Core Programming Language", "Clean syntax, rich data science ecosystem, rapid prototyping."),
        ("Streamlit (>= 1.28)", "Interactive Web Framework", "Turns Python scripts into reactive, modern web applications without needing HTML/JS."),
        ("NetworkX", "Graph Data Structures & Algorithms", "Specialized library for building, manipulating, and analyzing complex network graphs."),
        ("Pandas", "Data Ingestion & Grouping", "High-performance tabular data manipulation, filtering, and aggregation."),
        ("Matplotlib", "Custom Network Visualization", "Fine-grained control over bipartite node positioning, custom colors, and high-DPI rendering.")
    ]
    for idx, (t_n, t_r, t_w) in enumerate(stack_data):
        row = t_stack.rows[idx+1]
        row.cells[0].paragraphs[0].add_run(t_n)
        row.cells[1].paragraphs[0].add_run(t_r)
        row.cells[2].paragraphs[0].add_run(t_w)
    style_table(t_stack, [Inches(1.8), Inches(2.2), Inches(2.5)])

    # ---------------------------------------------------------------------------
    # 4. STEP-BY-STEP BUILD GUIDE (FROM BEGINNING TO END)
    # ---------------------------------------------------------------------------
    add_h1("4. Step-by-Step Construction Guide (From Scratch to Finished App)")
    add_body(
        "Follow these 8 sequential steps to build the complete MelodyMap system on any computer."
    )

    # STEP 1
    add_h2("Step 1: Project Directory & Environment Setup")
    add_body(
        "Create a clean folder on your machine and set up an isolated Python virtual environment. This ensures package dependencies "
        "do not conflict with other software on your computer."
    )
    add_code_block(
        "# Open your terminal or command prompt\n"
        "mkdir GraphRecommendation\n"
        "cd GraphRecommendation\n\n"
        "# Create a virtual environment named .venv\n"
        "python3 -m venv .venv\n\n"
        "# Activate the environment:\n"
        "# On macOS/Linux:\n"
        "source .venv/bin/activate\n"
        "# On Windows:\n"
        ".venv\\Scripts\\activate"
    )
    add_body("Next, create a `requirements.txt` file specifying the exact four libraries needed:")
    add_code_block(
        "pandas\n"
        "networkx\n"
        "streamlit>=1.28\n"
        "matplotlib"
    )
    add_body("Install the dependencies using pip:")
    add_code_block("pip install -r requirements.txt")

    # STEP 2
    add_h2("Step 2: Designing the Dataset (`interactions.csv`)")
    add_body(
        "The application needs interaction records linking users to items. Create a file named `interactions.csv` in the project root. "
        "Each row represents one interaction and contains three columns: User_ID, Item_ID, and Interaction."
    )
    add_code_block(
        "User_ID,Item_ID,Interaction\n"
        "U01,Song_A,Listen\n"
        "U01,Song_B,Like\n"
        "U02,Song_A,Listen\n"
        "U02,Song_B,Like\n"
        "U02,Song_C,Listen\n"
        "U03,Song_B,Like\n"
        "U03,Song_D,Listen\n"
        "U04,Song_A,Listen\n"
        "U04,Song_C,Like\n"
        "U04,Song_D,Listen\n"
        "U05,Song_B,Listen\n"
        "U05,Song_C,Like\n"
        "U05,Song_E,Listen"
    )
    add_body(
        "Notice how the data is structured: U01 and U02 both interacted with Song_A and Song_B, establishing a strong connection. "
        "U02 also listened to Song_C, making Song_C a natural candidate for U01!"
    )

    # STEP 3
    add_h2("Step 3: Ingesting and Caching Data with Pandas")
    add_body(
        "In `app.py`, we load the CSV file using Pandas. Because Streamlit re-runs the entire Python script whenever a user interacts "
        "with a widget (like clicking a button or changing a dropdown), we use Streamlit's `@st.cache_data` decorator. "
        "This caches the data in memory so the file is read only once, keeping the UI instantaneous."
    )
    add_code_block(
        "import pandas as pd\n"
        "import streamlit as st\n"
        "from pathlib import Path\n\n"
        "BASE_DIR = Path(__file__).parent\n"
        "DATA_PATH = BASE_DIR / 'interactions.csv'\n\n"
        "@st.cache_data\n"
        "def load_data():\n"
        "    data = pd.read_csv(DATA_PATH)\n"
        "    required = {'User_ID', 'Item_ID', 'Interaction'}\n"
        "    if not required.issubset(data.columns):\n"
        "        raise ValueError('Dataset must contain User_ID, Item_ID, and Interaction')\n"
        "    return data\n\n"
        "df = load_data()\n"
        "users = sorted(df['User_ID'].unique())\n"
        "items = sorted(df['Item_ID'].unique())\n\n"
        "# High-performance pre-indexing to avoid slow loop queries\n"
        "@st.cache_data\n"
        "def get_user_items_map(data):\n"
        "    return data.groupby('User_ID')['Item_ID'].apply(set).to_dict()\n\n"
        "user_items_map = get_user_items_map(df)"
    )

    # STEP 4
    add_h2("Step 4: Building the Bipartite Graph with NetworkX")
    add_body(
        "Now we construct the graph representation. We instantiate an empty `nx.Graph()`, add user nodes with the attribute "
        "`node_type='user'`, item nodes with `node_type='item'`, and connect them with edges containing the `interaction` attribute."
    )
    add_code_block(
        "import networkx as nx\n\n"
        "G = nx.Graph()\n\n"
        "# Add user vertices\n"
        "for user in users:\n"
        "    G.add_node(user, node_type='user')\n\n"
        "# Add item vertices\n"
        "for item in items:\n"
        "    G.add_node(item, node_type='item')\n\n"
        "# Add interaction edges\n"
        "for _, row in df.iterrows():\n"
        "    G.add_edge(\n"
        "        row['User_ID'],\n"
        "        row['Item_ID'],\n"
        "        interaction=row['Interaction']\n"
        "    )"
    )

    # STEP 5
    add_h2("Step 5: The Recommendation Engine (`get_recommendations`)")
    add_body(
        "This function is the mathematical core of the project. It takes a `selected_user` and performs four logical operations:\n"
        "1. Identify Similar Users: Finds every other user who shares at least one common item.\n"
        "2. Compute Jaccard Similarity: Calculates $|A \\cap B| / |A \\cup B|$ for each shared user.\n"
        "3. Mine Candidate Items: Identifies songs that similar users interacted with that the target user has never heard.\n"
        "4. Calculate Weighted Affinity Score: For each candidate item, computes:\n"
        "   Score = Sum over similar users of [ Jaccard(Target, Other) * Weight(Interaction) ]\n"
        "   where Like = 2.0 and Listen = 1.0."
    )
    add_code_block(
        "from collections import Counter\n\n"
        "INTERACTION_WEIGHTS = {'Like': 2.0, 'Listen': 1.0}\n\n"
        "def get_recommendations(selected_user):\n"
        "    user_items = user_items_map.get(selected_user, set())\n"
        "    similar_users = []\n\n"
        "    for other_user in users:\n"
        "        if other_user == selected_user:\n"
        "            continue\n"
        "        other_items = user_items_map.get(other_user, set())\n"
        "        common = user_items.intersection(other_items)\n"
        "        if common:\n"
        "            union = user_items.union(other_items)\n"
        "            jaccard = len(common) / len(union) if union else 0.0\n"
        "            similar_users.append({\n"
        "                'User': other_user,\n"
        "                'Common Items': len(common),\n"
        "                'Shared Items': sorted(common),\n"
        "                '_similarity': jaccard\n"
        "            })\n\n"
        "    similar_users.sort(key=lambda x: (x['Common Items'], x['_similarity']), reverse=True)\n\n"
        "    recommendation_scores = Counter()\n"
        "    for sim in similar_users:\n"
        "        other_user = sim['User']\n"
        "        other_items = user_items_map.get(other_user, set())\n"
        "        new_items = other_items - user_items\n"
        "        sim_weight = sim['_similarity']\n\n"
        "        for item in new_items:\n"
        "            interaction = G[other_user][item].get('interaction', 'Listen')\n"
        "            weight = INTERACTION_WEIGHTS.get(interaction, 1.0)\n"
        "            recommendation_scores[item] += sim_weight * weight\n\n"
        "    recommendations = [\n"
        "        {'Item': item, 'Score': round(score, 2)}\n"
        "        for item, score in recommendation_scores.most_common()\n"
        "    ]\n"
        "    clean_sim_users = [{'User': u['User'], 'Common Items': u['Common Items'], 'Shared Items': u['Shared Items']} for u in similar_users]\n"
        "    return user_items, clean_sim_users, recommendations"
    )

    # STEP 6
    add_h2("Step 6: Building the 5 Streamlit Pages")
    add_body(
        "Streamlit makes multi-page navigation effortless using `st.sidebar.radio`. MelodyMap offers five dedicated views:"
    )

    add_numbered("1.", "Home Page: ", "Presents an editorial hero header, live network metrics (Total Users, Total Items, Interactions, Graph Nodes), quick-navigation buttons, and a 3-step explanation of the recommendation workflow.")
    add_numbered("2.", "Discover Page: ", "The flagship recommendation interface. Users pick a profile from a dropdown, view their existing listening history formatted as elegant card badges, toggle between Top 3 or Top 5 results, search items dynamically, and view recommendation cards featuring affinity scores and progress bars.")
    add_numbered("3.", "User Insights Page: ", "A clinical analytical profile of a single user. Displays their interaction volume, number of similar network peers, an itemized table of their history, and the full ranked table of recommendations.")
    add_numbered("4.", "Network Explorer Page: ", "Renders the actual Bipartite Graph using Matplotlib. Users appear on the left column (in rose `#E9A6C1`), items on the right (in lavender `#B8A4E8`), with connecting edges (`#C5B6D1`). Accompanied by graph theory concept explainers and a node degree centrality table.")
    add_numbered("5.", "Analytics Page: ", "System-wide macro analytics: bar charts of item popularity and user interaction activity, interaction distribution table (Likes vs. Listens), complete raw dataset viewer, and a one-click CSV download button.")

    # STEP 7
    add_h2("Step 7: Editorial UI Styling (`style.css` and `.streamlit/config.toml`)")
    add_body(
        "To elevate the app from a plain data dashboard to a polished product, custom CSS is injected from `style.css`. Key styling choices include:\n"
        "• Color Palette: Rose `#E9A6C1`, Lavender `#B8A4E8`, Purple `#8064B5`, and clean white surfaces `#FFFFFF`.\n"
        "• Typography: Modern geometric sans-serif (`DM Sans`) for body text and elegant serif (`Playfair Display`) for sidebar headers.\n"
        "• Elevation: Soft box-shadows (`rgba(117, 76, 125, 0.07)`) and micro-interaction hover lift animations (`transform: translateY(-3px)`)."
    )

    # STEP 8
    add_h2("Step 8: Running and Verifying the System")
    add_body(
        "Launch the Streamlit web server with a single terminal command from inside the project directory:"
    )
    add_code_block("streamlit run app.py")
    add_body(
        "Streamlit will compile the application and open your default web browser to `http://localhost:8501` (or `8502` if port 8501 is occupied). "
        "You will see the fully functional MelodyMap application live and ready for music discovery!"
    )

    # ---------------------------------------------------------------------------
    # 5. KEY BUGS FIXED & ENGINEERING LESSONS
    # ---------------------------------------------------------------------------
    add_h1("5. Key Bugs Fixed & Engineering Lessons")
    add_body(
        "During development and code auditing, six subtle bugs and performance bottlenecks were identified and resolved. "
        "Understanding these fixes provides valuable software engineering insights:"
    )

    t_bugs = doc.add_table(rows=7, cols=3)
    t_bugs.rows[0].cells[0].paragraphs[0].add_run("ISSUE / SYMPTOM").bold = True
    t_bugs.rows[0].cells[1].paragraphs[0].add_run("ROOT CAUSE IN CODE").bold = True
    t_bugs.rows[0].cells[2].paragraphs[0].add_run("HOW WE RESOLVED IT").bold = True
    bug_data = [
        ("Matplotlib Label Clipping", "ax.text(0, 0.4, 'USERS') placed labels outside default graph node coordinate limits.", "Added explicit bounds ax.set_ylim(min_y - 0.6, 0.9) and ax.set_xlim(-0.6, 2.6) before tight_layout()."),
        ("st.html() Crash on Older Streamlit", "st.html() only exists in Streamlit >= 1.34; older versions throw AttributeError.", "Replaced with st.markdown(..., unsafe_allow_html=True) and pinned streamlit>=1.28 in requirements."),
        ("Unweighted Scoring Flaw", "recommendation_scores[item] += 1 counted all similar users equally.", "Implemented Jaccard similarity weighting (|A∩B| / |A∪B|) so high-affinity users carry more weight."),
        ("Ignored Interaction Type", "Graph edges stored 'Like' vs 'Listen', but the algorithm ignored it completely.", "Added INTERACTION_WEIGHTS = {'Like': 2.0, 'Listen': 1.0} multiplied into each item score."),
        ("DataFrame Filtering Loop Lag", "df[df['User_ID'] == x] executed linear table scans on every loop iteration.", "Pre-built cached lookup dictionary user_items_map via groupby() for instant O(1) set operations."),
        ("Catalog Saturation Silent Blank", "When a user had heard all songs, app showed generic 'No recommendations' with no reason.", "Added check len(user_items) >= len(items) displaying 'You have already interacted with the entire catalog.'")
    ]
    for idx, (b_i, b_r, b_s) in enumerate(bug_data):
        row = t_bugs.rows[idx+1]
        row.cells[0].paragraphs[0].add_run(b_i)
        row.cells[1].paragraphs[0].add_run(b_r)
        row.cells[2].paragraphs[0].add_run(b_s)
    style_table(t_bugs, [Inches(1.8), Inches(2.2), Inches(2.5)])

    # ---------------------------------------------------------------------------
    # 6. FUTURE EXPANSIONS
    # ---------------------------------------------------------------------------
    add_h1("6. Future Expansions & Scaling Up")
    add_body(
        "While MelodyMap is already an elegant demonstration of bipartite collaborative filtering, here is how it can be scaled for millions of users:\n"
        "• Implicit Feedback Decay: Incorporate timestamps so that a track listened to yesterday carries more weight than one listened to six months ago.\n"
        "• Audio Feature Integration (Hybrid Filtering): In addition to user connections, analyze musical features (tempo, key, acousticness, genre) using Spotify or Librosa APIs.\n"
        "• Graph Neural Networks (LightGCN): Train embeddings over the bipartite graph using deep learning architectures like LightGCN or PinSage (used by Pinterest) for sub-millisecond vector similarity search.\n"
        "• Audio Playback: Integrate the Spotify Web Playback SDK or YouTube audio snippets directly into recommendation cards so listeners can preview tracks instantly."
    )

    # ---------------------------------------------------------------------------
    # 7. SUMMARY & CONCLUSION
    # ---------------------------------------------------------------------------
    add_h1("7. Summary & Conclusion")
    add_body(
        "MelodyMap proves that powerful recommendation engines do not need to be impenetrable black boxes. By modeling user behaviors as "
        "bipartite networks, computing intuitive mathematical metrics like Jaccard similarity, and visualizing connections through interactive "
        "interfaces, recommendation systems become explainable, transparent, and educational."
    )
    add_body(
        "Whether you are studying data structures, exploring graph theory, or building full-stack data applications, MelodyMap provides a "
        "clean, production-grade template for converting relational interaction data into actionable discovery."
    )

    # Save to both locations
    out1 = "/Users/alshadh/Desktop/GraphRecommendation/Graph_Recommendation_Project_Report.docx"
    out2 = "/Users/alshadh/Desktop/Graph_Recommendation_Project_Report.docx"
    doc.save(out1)
    doc.save(out2)
    print(f"Report successfully generated and saved to:\n  1. {out1}\n  2. {out2}")

if __name__ == '__main__':
    build_report()
