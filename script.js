// --- State Management ---
let SQL = null;
let db = null;
let currentTopicId = 1;
let completedTopics = JSON.parse(localStorage.getItem('sql_completed_topics') || '[]');

// --- UI Elements ---
const topicListEl = document.getElementById('topic-list');
const topicNumberEl = document.getElementById('topic-number');
const topicTitleEl = document.getElementById('topic-title');
const topicAuthorEl = document.getElementById('topic-author');
const lessonContentEl = document.getElementById('lesson-content');
const challengeDescEl = document.getElementById('challenge-description');
const challengeHintEl = document.getElementById('challenge-hint');
const hintBoxEl = document.getElementById('hint-box');
const sqlEditorEl = document.getElementById('sql-editor');
const consoleBodyEl = document.getElementById('console-body');
const executionTimeEl = document.getElementById('execution-time');
const schemaViewerEl = document.getElementById('schema-viewer');
const successBannerEl = document.getElementById('success-banner');

// --- Button Events ---
document.getElementById('btn-run-query').addEventListener('click', runUserQuery);
document.getElementById('btn-clear-sql').addEventListener('click', () => sqlEditorEl.value = '');
document.getElementById('btn-format-sql').addEventListener('click', formatSQLText);
document.getElementById('btn-show-hint').addEventListener('click', toggleHint);
document.getElementById('btn-reset-db').addEventListener('click', handleResetDatabase);
document.getElementById('btn-next-topic').addEventListener('click', goToNextTopic);
document.getElementById('reset-progress-btn').addEventListener('click', resetAllProgress);

// --- Tab Switching ---
const tabButtons = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        tabButtons.forEach(b => b.classList.remove('active'));
        tabContents.forEach(c => c.classList.add('hidden'));
        
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.remove('hidden');
    });
});

// --- Chip Shortcuts ---
document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
        const sqlText = chip.dataset.sql;
        const cursorPosition = sqlEditorEl.selectionStart;
        const textBefore = sqlEditorEl.value.substring(0, cursorPosition);
        const textAfter = sqlEditorEl.value.substring(sqlEditorEl.selectionEnd);
        
        sqlEditorEl.value = textBefore + sqlText + textAfter;
        sqlEditorEl.focus();
        sqlEditorEl.selectionStart = cursorPosition + sqlText.length;
        sqlEditorEl.selectionEnd = cursorPosition + sqlText.length;
    });
});

// --- sql.js WASM Loader ---
initSqlJs({
    locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.8.0/${file}`
}).then(sqlModule => {
    SQL = sqlModule;
    initDatabase();
    initApp();
}).catch(err => {
    console.error("No se pudo iniciar SQLite WASM:", err);
    consoleBodyEl.innerHTML = `
        <div class="console-error">
            Error al inicializar la base de datos SQL.
            Detalles: No se pudo cargar el módulo WebAssembly de sql.js.
            Por favor, comprueba tu conexión a Internet e intenta recargar la página.
        </div>
    `;
});

// --- Database Schema and Data ---
const BASE_SCHEMA = `
CREATE TABLE profesores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    especialidad TEXT NOT NULL
);

CREATE TABLE alumnos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    edad INTEGER NOT NULL,
    correo TEXT NOT NULL,
    fecha_registro DATE DEFAULT (date('now'))
);

CREATE TABLE cursos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo TEXT NOT NULL,
    creditos INTEGER DEFAULT 3,
    profesor_id INTEGER,
    FOREIGN KEY(profesor_id) REFERENCES profesores(id)
);

CREATE TABLE matriculas (
    alumno_id INTEGER,
    curso_id INTEGER,
    calificacion REAL,
    fecha_inscripcion DATE,
    PRIMARY KEY(alumno_id, curso_id),
    FOREIGN KEY(alumno_id) REFERENCES alumnos(id),
    FOREIGN KEY(curso_id) REFERENCES cursos(id)
);

CREATE TABLE log_auditoria (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mensaje TEXT,
    fecha DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

const BASE_DATA = `
INSERT INTO profesores (id, nombre, especialidad) VALUES 
(1, 'Santiago Ortiz', 'Bases de Datos'),
(2, 'Rai Ramirez', 'Diseño de Software'),
(3, 'Abraham Flores', 'Programación Avanzada'),
(4, 'Regina Cruz', 'Ciencias de la Computación');

INSERT INTO alumnos (id, nombre, edad, correo, fecha_registro) VALUES
(1, 'Alejandro Gomez', 20, 'alejandro@email.com', '2026-01-15'),
(2, 'Sofía Castro', 19, 'sofia@email.com', '2026-02-10'),
(3, 'Brayan Ruiz', 22, 'brayan@email.com', '2025-11-20'),
(4, 'Gabriela Torres', 18, 'gaby@email.com', '2026-03-01'),
(5, 'Ian Jimenez', 21, 'ian@email.com', '2025-12-05');

INSERT INTO cursos (id, titulo, creditos, profesor_id) VALUES
(1, 'SQL y Bases de Datos', 4, 1),
(2, 'Diseño de UX/UI', 3, 2),
(3, 'Desarrollo Frontend', 4, 3);

INSERT INTO matriculas (alumno_id, curso_id, calificacion, fecha_inscripcion) VALUES
(1, 1, 9.5, '2026-01-16'),
(1, 2, 8.0, '2026-01-18'),
(2, 1, 8.5, '2026-02-11'),
(3, 1, 10.0, '2025-11-21'),
(3, 3, 9.0, '2025-11-25'),
(4, 2, 7.5, '2026-03-02'),
(5, 3, 6.8, '2025-12-06');
`;

function initDatabase() {
    if (db) {
        db.close();
    }
    db = new SQL.Database();
    db.run(BASE_SCHEMA);
    db.run(BASE_DATA);
    
    // Register custom UDF for Topic 24
    db.create_function("DUP_TEXTO", function(text) {
        return text ? (text + text) : "";
    });

    renderSchema();
}

function handleResetDatabase() {
    initDatabase();
    printConsoleSuccess("Base de datos restablecida al estado inicial.");
    successBannerEl.classList.add('hidden');
    renderSchema();
}

// --- Topic Definitions ---
const topics = [
    {
        id: 1,
        title: "Intro BD Relacional",
        author: "Santiago",
        image: "img/intro a las bases de datos.jpg",
        theory: `
            <h2>Introducción a las Bases de Datos Relacionales</h2>
            <p>Una <strong>Base de Datos Relacional</strong> organiza los datos en tablas bidimensionales formadas por filas (registros) y columnas (campos). Cada tabla representa una entidad del mundo real (por ejemplo, <code>alumnos</code>, <code>profesores</code>).</p>
            <p>Para administrar estas bases de datos se utiliza un **SGBD** (Sistema de Gestión de Bases de Datos) como MySQL, PostgreSQL, SQL Server o, en nuestro caso, **SQLite**, un motor ligero incrustado en el navegador.</p>
            <p>La estructura básica de una consulta de selección es:</p>
            <div class="code-example"><pre>SELECT columna1, columna2 FROM nombre_tabla;</pre></div>
            <p>Si deseas seleccionar todas las columnas de una tabla, utiliza el asterisco (<code>*</code>).</p>
        `,
        challenge: "Haz tu primera consulta. Trae la lista completa de todos los profesores registrados. Consulta todos los campos de la tabla <code>profesores</code>.",
        hint: "Utiliza: SELECT * FROM profesores;",
        placeholder: "-- Escribe tu consulta aquí\n",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            // Expected columns: id, nombre, especialidad
            const columns = result[0].columns;
            const values = result[0].values;
            return columns.includes('nombre') && columns.includes('especialidad') && values.length >= 4;
        }
    },
    {
        id: 2,
        title: "Diseño de Base de Datos",
        author: "Rai",
        image: "img/diseño de bd.jpg",
        theory: `
            <h2>Diseño de Base de Datos</h2>
            <p>El diseño de una base de datos implica definir las tablas, las columnas, los tipos de datos y cómo se relacionan entre sí. La meta es almacenar la información de forma estructurada para evitar redundancia e inconsistencias.</p>
            <p>En SQLite, la metadata sobre las tablas existentes se guarda en una tabla del sistema llamada <code>sqlite_master</code>.</p>
            <p>Puedes listar las tablas del sistema haciendo una consulta a esta tabla especial:</p>
            <div class="code-example"><pre>SELECT name FROM sqlite_master WHERE type='table';</pre></div>
        `,
        challenge: "Consulta la tabla del sistema <code>sqlite_master</code> para ver el listado de los nombres de todas las tablas físicas existentes en la base de datos.",
        hint: "Escribe exactamente: SELECT name FROM sqlite_master WHERE type='table';",
        placeholder: "SELECT name FROM sqlite_master WHERE ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const values = result[0].values.map(v => v[0]);
            return values.includes('alumnos') && values.includes('profesores') && values.includes('cursos');
        }
    },
    {
        id: 3,
        title: "Crear BD y tablas / Restricciones",
        author: "Brayan / Gaby",
        image: "img/crear tablas.jpg",
        theory: `
            <h2>Crear Tablas y Restricciones (DDL)</h2>
            <p>La sentencia <code>CREATE TABLE</code> se utiliza para crear una nueva tabla. Al definir una tabla, podemos aplicar restricciones (constraints) a las columnas para asegurar la integridad de los datos:</p>
            <ul>
                <li><code>PRIMARY KEY</code>: Identifica de forma única cada fila.</li>
                <li><code>NOT NULL</code>: Impide que el campo quede vacío.</li>
                <li><code>CHECK</code>: Evalúa que el valor cumpla una condición lógica.</li>
                <li><code>AUTOINCREMENT</code>: Autogenera un número entero secuencial.</li>
            </ul>
            <div class="code-example"><pre>CREATE TABLE estudiantes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    edad INTEGER CHECK(edad >= 18)
);</pre></div>
        `,
        challenge: "Crea una tabla llamada <code>estudiantes</code> que tenga las columnas: <code>id</code> (INTEGER PRIMARY KEY AUTOINCREMENT), <code>nombre</code> (TEXT NOT NULL) y <code>edad</code> (INTEGER con una restricción CHECK para que sea mayor o igual a 18).",
        hint: "Usa la sintaxis exacta del bloque de ejemplo anterior.",
        placeholder: "CREATE TABLE estudiantes (\n    ...\n);",
        validate: (db, query, result) => {
            // Check if table 'estudiantes' exists
            try {
                const check = db.exec("SELECT * FROM sqlite_master WHERE type='table' AND name='estudiantes';");
                if (check.length === 0) return false;
                
                // Let's test check constraints
                try {
                    db.run("INSERT INTO estudiantes (nombre, edad) VALUES ('Prueba', 17);");
                    // If it succeeded, CHECK constraint failed to restrict
                    return false;
                } catch(e) {
                    // Expect failure due to CHECK constraint
                }
                
                try {
                    db.run("INSERT INTO estudiantes (nombre, edad) VALUES (NULL, 20);");
                    // If it succeeded, NOT NULL constraint failed
                    return false;
                } catch(e) {
                    // Expect failure due to NOT NULL
                }
                
                return true;
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 4,
        title: "Modificar y eliminar Tablas",
        author: "Dilan",
        image: "img/modificar y eliminar tablas.jpg",
        theory: `
            <h2>Modificar y Eliminar Tablas (DDL)</h2>
            <p>Para alterar la estructura de una tabla existente (como añadir una columna), utilizamos la sentencia <code>ALTER TABLE</code>. Para eliminar una tabla por completo, usamos <code>DROP TABLE</code>.</p>
            <p><strong>Añadir una columna:</strong></p>
            <div class="code-example"><pre>ALTER TABLE nombre_tabla ADD COLUMN nombre_columna tipo_dato;</pre></div>
            <p><strong>Eliminar una tabla:</strong></p>
            <div class="code-example"><pre>DROP TABLE nombre_tabla;</pre></div>
        `,
        challenge: "Modifica la tabla <code>profesores</code> agregando una nueva columna llamada <code>correo</code> de tipo <code>TEXT</code>.",
        hint: "Utiliza: ALTER TABLE profesores ADD COLUMN correo TEXT;",
        placeholder: "ALTER TABLE profesores ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("PRAGMA table_info(profesores);");
                const columns = check[0].values.map(v => v[1]);
                return columns.includes('correo');
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 5,
        title: "Foreign key / Normalización",
        author: "Diego / Irving",
        image: "img/foreign key.jpg",
        theory: `
            <h2>Llaves Foráneas (Foreign Keys) y Relaciones</h2>
            <p>Una <strong>llave foránea (Foreign Key)</strong> es una columna en una tabla que apunta a la llave primaria de otra tabla. Esto establece una relación de integridad referencial entre ambas tablas, evitando registros "huérfanos".</p>
            <p>Para declarar una llave foránea en SQLite al crear una tabla:</p>
            <div class="code-example"><pre>CREATE TABLE pedidos (
    id INTEGER PRIMARY KEY,
    monto REAL,
    cliente_id INTEGER,
    FOREIGN KEY(cliente_id) REFERENCES clientes(id)
);</pre></div>
        `,
        challenge: "Crea una tabla llamada <code>cursos_nuevos</code> que contenga: <code>id</code> (INTEGER PRIMARY KEY), <code>titulo</code> (TEXT) y <code>profesor_id</code> (INTEGER) configurado como una llave foránea que hace referencia a la columna <code>id</code> de la tabla <code>profesores</code>.",
        hint: "CREATE TABLE cursos_nuevos (id INTEGER PRIMARY KEY, titulo TEXT, profesor_id INTEGER, FOREIGN KEY(profesor_id) REFERENCES profesores(id));",
        placeholder: "CREATE TABLE cursos_nuevos (\n    ...\n);",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT sql FROM sqlite_master WHERE name='cursos_nuevos';");
                if (check.length === 0) return false;
                const ddl = check[0].values[0][0].toLowerCase();
                return ddl.includes('foreign key') && ddl.includes('profesor_id') && ddl.includes('references profesores');
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 6,
        title: "Insertar Registros",
        author: "Brayan",
        image: "img/insertar registro.jpg",
        theory: `
            <h2>Insertar Registros (DML)</h2>
            <p>La sentencia <code>INSERT INTO</code> se utiliza para añadir nuevas filas a una tabla de la base de datos.</p>
            <p><strong>Sintaxis básica:</strong></p>
            <div class="code-example"><pre>INSERT INTO nombre_tabla (columna1, columna2) 
VALUES (valor1, valor2);</pre></div>
            <p>Si vas a insertar valores en todas las columnas y en el orden de definición, puedes omitir la lista de columnas.</p>
        `,
        challenge: "Inserta un nuevo profesor en la tabla <code>profesores</code> con el nombre <code>'María Lopez'</code> y la especialidad <code>'Ciencia de Datos'</code>.",
        hint: "INSERT INTO profesores (nombre, especialidad) VALUES ('María Lopez', 'Ciencia de Datos');",
        placeholder: "INSERT INTO profesores ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT * FROM profesores WHERE nombre='María Lopez';");
                if (check.length === 0) return false;
                return check[0].values[0][2] === 'Ciencia de Datos';
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 7,
        title: "Eliminar Registros",
        author: "Esteban",
        image: "img/eliminar registros.jpg",
        theory: `
            <h2>Eliminar Registros (DML)</h2>
            <p>La sentencia <code>DELETE FROM</code> se utiliza para borrar registros de una tabla.</p>
            <p><strong>IMPORTANTE:</strong> Si no utilizas la cláusula <code>WHERE</code>, se eliminarán **todos** los registros de la tabla.</p>
            <div class="code-example"><pre>DELETE FROM nombre_tabla WHERE condicion;</pre></div>
        `,
        challenge: "Elimina de la tabla <code>alumnos</code> al alumno que tiene el <code>id</code> número 3.",
        hint: "DELETE FROM alumnos WHERE id = 3;",
        placeholder: "DELETE FROM alumnos WHERE ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT * FROM alumnos WHERE id = 3;");
                return check.length === 0; // Debería no haber resultados
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 8,
        title: "Actualizar Registros",
        author: "Ian",
        image: "img/update.jpg",
        theory: `
            <h2>Actualizar Registros (DML)</h2>
            <p>La sentencia <code>UPDATE</code> se utiliza para modificar los valores de columnas existentes en una tabla.</p>
            <p>Al igual que DELETE, debes usar <code>WHERE</code> para indicar qué filas deben actualizarse, de lo contrario se modificarán todas.</p>
            <div class="code-example"><pre>UPDATE nombre_tabla 
SET columna1 = nuevo_valor1, columna2 = nuevo_valor2
WHERE condicion;</pre></div>
        `,
        challenge: "Actualiza la edad del alumno llamado <code>'Sofía Castro'</code> a 22 años en la tabla <code>alumnos</code>.",
        hint: "UPDATE alumnos SET edad = 22 WHERE nombre = 'Sofía Castro';",
        placeholder: "UPDATE alumnos SET ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT edad FROM alumnos WHERE nombre = 'Sofía Castro';");
                if (check.length === 0) return false;
                return check[0].values[0][0] === 22;
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 9,
        title: "Seleccionar Registros",
        author: "Julieta",
        image: "img/seleccionar registros.jpg",
        theory: `
            <h2>Seleccionar Registros con WHERE (DQL)</h2>
            <p>La cláusula <code>WHERE</code> nos permite filtrar las filas devueltas en base a una condición lógica.</p>
            <p>Puedes usar operadores relacionales como <code>=</code>, <code>&gt;</code>, <code>&lt;</code>, <code>&gt;=</code>, <code>&lt;=</code>, y <code>&lt;&gt;</code> (diferente).</p>
            <div class="code-example"><pre>SELECT nombre, correo 
FROM alumnos 
WHERE edad > 18;</pre></div>
        `,
        challenge: "Selecciona el <code>nombre</code> y la <code>edad</code> de todos los alumnos que tengan más de 20 años.",
        hint: "SELECT nombre, edad FROM alumnos WHERE edad > 20;",
        placeholder: "SELECT nombre, edad FROM alumnos WHERE ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const cols = result[0].columns;
            const vals = result[0].values;
            if (cols.length !== 2 || !cols.includes('nombre') || !cols.includes('edad')) return false;
            
            // Check if all selected values have age > 20
            return vals.every(v => v[1] > 20) && vals.length > 0;
        }
    },
    {
        id: 10,
        title: "Operadores lógicos y de comparación",
        author: "Hector & Charbel",
        image: "img/operadores.jpg",
        theory: `
            <h2>Operadores Lógicos y de Comparación</h2>
            <p>Podemos combinar múltiples condiciones en el <code>WHERE</code> usando los operadores lógicos:</p>
            <ul>
                <li><code>AND</code>: Verdadero si ambas condiciones se cumplen.</li>
                <li><code>OR</code>: Verdadero si al menos una se cumple.</li>
                <li><code>NOT</code>: Invierte el valor lógico.</li>
                <li><code>BETWEEN valor1 AND valor2</code>: Filtra un rango inclusivo.</li>
                <li><code>LIKE 'patron%'</code>: Compara textos con comodines (<code>%</code> representa cualquier texto).</li>
                <li><code>IN (v1, v2, ...)</code>: Compara contra una lista de valores específicos.</li>
            </ul>
            <div class="code-example"><pre>SELECT * FROM alumnos 
WHERE edad BETWEEN 18 AND 22 
  AND nombre LIKE 'S%';</pre></div>
        `,
        challenge: "Selecciona a todos los alumnos que tengan entre 18 y 21 años (inclusive) y cuyo nombre comience con la letra 'A'.",
        hint: "SELECT * FROM alumnos WHERE edad BETWEEN 18 AND 21 AND nombre LIKE 'A%';",
        placeholder: "SELECT * FROM alumnos WHERE ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const vals = result[0].values;
            // Let's verify each row manually matches condition
            return vals.every(v => v[2] >= 18 && v[2] <= 21 && v[1].startsWith('A')) && vals.length > 0;
        }
    },
    {
        id: 11,
        title: "Order by / limit / Top",
        author: "Abraham",
        image: "img/order by.jpg",
        theory: `
            <h2>Ordenar y Limitar Resultados</h2>
            <p>La cláusula <code>ORDER BY</code> ordena los resultados según una o más columnas. Por defecto, ordena ascendentemente (<code>ASC</code>), pero se puede indicar orden descendente usando <code>DESC</code>.</p>
            <p>La cláusula <code>LIMIT</code> restringe el número máximo de filas que devuelve la consulta. En otros SGBD esto se hace con <code>TOP</code> (SQL Server).</p>
            <div class="code-example"><pre>SELECT * FROM alumnos 
ORDER BY edad DESC 
LIMIT 2;</pre></div>
        `,
        challenge: "Selecciona a los 3 alumnos más jóvenes de la tabla <code>alumnos</code>, ordenándolos de menor a mayor edad.",
        hint: "SELECT * FROM alumnos ORDER BY edad ASC LIMIT 3;",
        placeholder: "SELECT * FROM alumnos ORDER BY ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const vals = result[0].values;
            if (vals.length !== 3) return false;
            // Verify if it is sorted ASC by age (age is column index 2)
            return vals[0][2] <= vals[1][2] && vals[1][2] <= vals[2][2];
        }
    },
    {
        id: 12,
        title: "Funciones de texto",
        author: "Regina",
        image: "img/funciones de texto.jpg",
        theory: `
            <h2>Funciones de Cadena de Texto</h2>
            <p>Las funciones de texto permiten transformar y manipular los datos de tipo cadena dentro de una consulta:</p>
            <ul>
                <li><code>UPPER(texto)</code>: Convierte a letras mayúsculas.</li>
                <li><code>LOWER(texto)</code>: Convierte a letras minúsculas.</li>
                <li><code>LENGTH(texto)</code>: Devuelve el número de caracteres del texto.</li>
                <li><code>SUBSTR(texto, inicio, longitud)</code>: Extrae parte del texto.</li>
            </ul>
            <p>Puedes asignar un alias a las columnas resultantes usando la palabra clave <code>AS</code>.</p>
            <div class="code-example"><pre>SELECT UPPER(nombre) AS nombre_completo, LENGTH(correo) FROM alumnos;</pre></div>
        `,
        challenge: "Selecciona el nombre de todos los profesores en mayúsculas (nombra la columna como <code>nombre_mayus</code>) y la longitud del nombre de cada profesor (nombra la columna como <code>largo_nombre</code>).",
        hint: "SELECT UPPER(nombre) AS nombre_mayus, LENGTH(nombre) AS largo_nombre FROM profesores;",
        placeholder: "SELECT UPPER(nombre) AS ...",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const cols = result[0].columns;
            if (!cols.includes('nombre_mayus') || !cols.includes('largo_nombre')) return false;
            const vals = result[0].values;
            return vals.every(v => v[0] === v[0].toUpperCase() && v[1] === v[0].length) && vals.length > 0;
        }
    },
    {
        id: 13,
        title: "Funciones numéricas",
        author: "Zoe",
        image: "img/funciones numericas.jpg",
        theory: `
            <h2>Funciones Numéricas y de Agregación</h2>
            <p>Las funciones numéricas realizan cálculos sobre valores. Las principales funciones son:</p>
            <ul>
                <li><code>ROUND(valor, decimales)</code>: Redondea un número al número de decimales especificado.</li>
                <li><code>ABS(valor)</code>: Devuelve el valor absoluto.</li>
                <li><code>AVG(columna)</code>: Calcula el promedio de una columna.</li>
                <li><code>SUM(columna)</code>: Suma todos los valores de una columna.</li>
            </ul>
            <div class="code-example"><pre>SELECT ROUND(4.567, 2); -- Devuelve 4.57</pre></div>
        `,
        challenge: "Calcula el promedio general de la calificación de todas las matrículas redondeado a 1 decimal. Nombra la columna resultante como <code>promedio_general</code>.",
        hint: "SELECT ROUND(AVG(calificacion), 1) AS promedio_general FROM matriculas;",
        placeholder: "SELECT ROUND( ... ) AS promedio_general ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const cols = result[0].columns;
            if (!cols.includes('promedio_general')) return false;
            const val = result[0].values[0][0];
            // Average calculation of [9.5, 8.0, 8.5, 10.0, 9.0, 7.5, 6.8] is approx 8.47 -> Round(1) -> 8.5
            return Math.abs(val - 8.5) < 0.01;
        }
    },
    {
        id: 14,
        title: "Manejo de Fechas y horas",
        author: "Pedro",
        image: "img/Fecha y hora.jpg",
        theory: `
            <h2>Manejo de Fechas y Horas</h2>
            <p>SQLite almacena fechas en formato de texto ISO-8601 (<code>YYYY-MM-DD</code>). Para trabajar con ellas, disponemos de la función <code>strftime(formato, fecha)</code>.</p>
            <p>Los formatos más comunes son:</p>
            <ul>
                <li><code>%Y</code>: Año (4 dígitos)</li>
                <li><code>%m</code>: Mes (01-12)</li>
                <li><code>%d</code>: Día del mes (01-31)</li>
            </ul>
            <div class="code-example"><pre>SELECT * FROM alumnos 
WHERE strftime('%Y', fecha_registro) = '2026';</pre></div>
        `,
        challenge: "Obtén todas las inscripciones (de la tabla <code>matriculas</code>) cuya <code>fecha_inscripcion</code> haya sido en el año 2026.",
        hint: "SELECT * FROM matriculas WHERE strftime('%Y', fecha_inscripcion) = '2026';",
        placeholder: "SELECT * FROM matriculas WHERE ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const vals = result[0].values;
            // Rows should only have date starting with '2026' in col 3 (fecha_inscripcion)
            return vals.every(v => v[3].startsWith('2026')) && vals.length > 0;
        }
    },
    {
        id: 15,
        title: "Conceptos Generales y Tipos de Datos",
        author: "Profesorado",
        theory: `
            <h2>Conceptos Generales y Tipos de Datos</h2>
            <p>SQLite utiliza lo que se conoce como <strong>tipado dinámico</strong>. Hay 5 tipos de almacenamiento básicos:</p>
            <ul>
                <li><code>NULL</code>: Valor nulo.</li>
                <li><code>INTEGER</code>: Entero con signo.</li>
                <li><code>REAL</code>: Número flotante.</li>
                <li><code>TEXT</code>: Cadena de texto.</li>
                <li><code>BLOB</code>: Datos binarios (archivos, imágenes).</li>
            </ul>
            <p>Puedes usar la función <code>typeof(columna)</code> para verificar qué tipo de datos almacena una celda en específico.</p>
        `,
        challenge: "Obtén el tipo de datos que tiene almacenada la columna <code>edad</code> de la tabla <code>alumnos</code> (limita el resultado a un solo registro).",
        hint: "SELECT typeof(edad) FROM alumnos LIMIT 1;",
        placeholder: "SELECT typeof(edad) FROM ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const val = result[0].values[0][0];
            return val.toLowerCase() === 'integer';
        }
    },
    {
        id: 16,
        title: "Combinaciones Internas y Externas",
        author: "Mayte / Natalia",
        theory: `
            <h2>Combinaciones (JOINs)</h2>
            <p>Un <code>JOIN</code> se utiliza para consultar datos de dos o más tablas que están relacionadas por medio de columnas comunes (típicamente llaves primarias y foráneas).</p>
            <ul>
                <li><code>INNER JOIN</code>: Devuelve filas cuando hay una coincidencia en ambas tablas.</li>
                <li><code>LEFT JOIN</code>: Devuelve todas las filas de la tabla izquierda, y las filas coincidentes de la derecha (si no coinciden, muestra NULL).</li>
            </ul>
            <div class="code-example"><pre>SELECT a.nombre, c.titulo 
FROM alumnos a 
INNER JOIN matriculas m ON a.id = m.alumno_id
INNER JOIN cursos c ON m.curso_id = c.id;</pre></div>
        `,
        challenge: "Haz un <code>INNER JOIN</code> para mostrar: el nombre del alumno, el título del curso que está cursando, y su calificación obtenida.",
        hint: "SELECT a.nombre, c.titulo, m.calificacion FROM alumnos a INNER JOIN matriculas m ON a.id = m.alumno_id INNER JOIN cursos c ON m.curso_id = c.id;",
        placeholder: "SELECT a.nombre, c.titulo, m.calificacion\nFROM alumnos a\nINNER JOIN ...",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const cols = result[0].columns;
            if (cols.length !== 3) return false;
            // Result should link alumnos, matriculas, and cursos
            return result[0].values.length >= 7;
        }
    },
    {
        id: 17,
        title: "Subconsultas",
        author: "Abril / Mich",
        theory: `
            <h2>Subconsultas (Queries anidadas)</h2>
            <p>Una <strong>subconsulta</strong> es una consulta dentro de otra consulta. A menudo se utilizan en la cláusula <code>WHERE</code> junto con los operadores <code>IN</code>, <code>EXISTS</code>, o comparadores lógicos.</p>
            <div class="code-example"><pre>SELECT nombre FROM alumnos 
WHERE id IN (
    SELECT alumno_id FROM matriculas 
    WHERE calificacion > 8
);</pre></div>
        `,
        challenge: "Selecciona los nombres de los alumnos de la tabla <code>alumnos</code> que tengan al menos una calificación superior a 9.0, usando una subconsulta.",
        hint: "SELECT nombre FROM alumnos WHERE id IN (SELECT alumno_id FROM matriculas WHERE calificacion > 9);",
        placeholder: "SELECT nombre FROM alumnos WHERE id IN ( ... )",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const vals = result[0].values.map(v => v[0]);
            // Expected: Alejandro Gomez (9.5) and Brayan Ruiz (10.0)
            return vals.includes('Alejandro Gomez') && vals.includes('Brayan Ruiz') && vals.length === 2;
        }
    },
    {
        id: 18,
        title: "Creación de Vistas",
        author: "Zuriel",
        theory: `
            <h2>Creación de Vistas (VIEWS)</h2>
            <p>Una <strong>Vista</strong> es una tabla virtual basada en el conjunto de resultados de una consulta SQL. No almacena datos físicamente, sino que guarda la consulta para usarla como una tabla común.</p>
            <p>Se crean con la instrucción <code>CREATE VIEW</code>:</p>
            <div class="code-example"><pre>CREATE VIEW vista_ejemplo AS 
SELECT nombre, edad FROM alumnos WHERE edad > 20;</pre></div>
        `,
        challenge: "Crea una vista llamada <code>alumnos_destacados</code> que contenga el <code>nombre</code> del alumno y su <code>calificacion</code> para aquellos con calificación igual o superior a 9.0.",
        hint: "CREATE VIEW alumnos_destacados AS SELECT a.nombre, m.calificacion FROM alumnos a JOIN matriculas m ON a.id = m.alumno_id WHERE m.calificacion >= 9;",
        placeholder: "CREATE VIEW alumnos_destacados AS ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT * FROM sqlite_master WHERE type='view' AND name='alumnos_destacados';");
                if (check.length === 0) return false;
                
                // Query view to check if it behaves correctly
                const viewQuery = db.exec("SELECT * FROM alumnos_destacados;");
                return viewQuery[0].values.length >= 3; // Alejandro Gomez, Brayan Ruiz, Brayan Ruiz (course 3)
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 19,
        title: "Agrupación de Resultados",
        author: "Emi",
        theory: `
            <h2>Agrupación de Datos (GROUP BY & HAVING)</h2>
            <p>La cláusula <code>GROUP BY</code> agrupa filas que tienen los mismos valores en columnas de resumen, como calcular el promedio o contar elementos con funciones de agregación (<code>AVG</code>, <code>COUNT</code>).</p>
            <p>La cláusula <code>HAVING</code> se coloca después del GROUP BY para filtrar grupos, mientras que <code>WHERE</code> filtra filas antes de agrupar.</p>
            <div class="code-example"><pre>SELECT profesor_id, COUNT(*) 
FROM cursos 
GROUP BY profesor_id 
HAVING COUNT(*) > 1;</pre></div>
        `,
        challenge: "Agrupa las matrículas por <code>curso_id</code>, y obtén el <code>curso_id</code> junto con el promedio de calificación de cada curso, mostrando únicamente aquellos cursos cuyo promedio de calificaciones sea mayor o igual a 8.0.",
        hint: "SELECT curso_id, AVG(calificacion) FROM matriculas GROUP BY curso_id HAVING AVG(calificacion) >= 8.0;",
        placeholder: "SELECT curso_id, AVG(calificacion) FROM matriculas ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const vals = result[0].values;
            // Expected: Curso 1 (avg: 9.3) and Curso 3 (avg: 7.9 -> filtered out) and UX/UI 2 (avg: 7.75 -> filtered out).
            // Let's check if the averages are correct and filtered. Only course 1 (SQL y Bases de Datos) with average 9.33 should be here.
            return vals.length === 1 && vals[0][0] === 1 && vals[0][1] >= 9;
        }
    },
    {
        id: 20,
        title: "Combinaciones especiales",
        author: "Juan",
        theory: `
            <h2>Combinaciones Especiales (CROSS JOIN & FULL OUTER JOIN)</h2>
            <p>Un <code>CROSS JOIN</code> realiza un producto cartesiano, emparejando cada fila de la primera tabla con cada fila de la segunda tabla. No requiere condición ON.</p>
            <p>SQLite no soporta <code>FULL OUTER JOIN</code> nativo, pero este se simula combinando un <code>LEFT JOIN</code> y un <code>RIGHT JOIN</code> (simulado con orden inverso) usando la palabra clave <code>UNION</code>.</p>
            <div class="code-example"><pre>SELECT a.nombre, c.titulo 
FROM alumnos a 
CROSS JOIN cursos c;</pre></div>
        `,
        challenge: "Realiza un producto cartesiano (<code>CROSS JOIN</code>) entre la tabla <code>profesores</code> y la tabla <code>cursos</code>, devolviendo el nombre del profesor con el alias <code>prof_nombre</code> y el título del curso con el alias <code>curso_titulo</code>.",
        hint: "SELECT p.nombre AS prof_nombre, c.titulo AS curso_titulo FROM profesores p CROSS JOIN cursos c;",
        placeholder: "SELECT p.nombre AS prof_nombre, c.titulo AS curso_titulo FROM profesores p ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const cols = result[0].columns;
            if (!cols.includes('prof_nombre') || !cols.includes('curso_titulo')) return false;
            // 4 professors * 3 courses = 12 total rows.
            return result[0].values.length === 12;
        }
    },
    {
        id: 21,
        title: "Procedimiento almacenado",
        author: "Yisus",
        theory: `
            <h2>Procedimientos Almacenados</h2>
            <p>Un <strong>Procedimiento Almacenado</strong> es un conjunto de instrucciones SQL preparadas y guardadas en la base de datos para que puedan ser ejecutadas de forma repetida simplemente llamando su nombre.</p>
            <p>En bases de datos como MySQL o PostgreSQL se declaran con <code>CREATE PROCEDURE</code> y se invocan con <code>CALL nombre_procedimiento()</code>.</p>
            <p><em>Nota:</em> SQLite no soporta procedimientos almacenados directamente en su motor nativo. En este tema, simularemos la llamada ejecutando el comando correspondiente en nuestra consola.</p>
        `,
        challenge: "Ejecuta el comando para llamar a nuestro procedimiento simulado de actualización: <code>CALL actualizar_promedios();</code>.",
        hint: "Escribe exactamente: CALL actualizar_promedios();",
        placeholder: "CALL ",
        validate: (db, query, result) => {
            const cleanQuery = query.trim().replace(/\s+/g, ' ').toLowerCase();
            return cleanQuery === 'call actualizar_promedios();' || cleanQuery === 'call actualizar_promedios()';
        }
    },
    {
        id: 22,
        title: "Triggers",
        author: "Ary",
        theory: `
            <h2>Disparadores (Triggers)</h2>
            <p>Un <strong>Trigger</strong> es un objeto de base de datos que se ejecuta o "dispara" automáticamente cuando ocurre un evento de modificación de datos (<code>INSERT</code>, <code>UPDATE</code>, <code>DELETE</code>) en una tabla específica.</p>
            <p><strong>Sintaxis básica en SQLite:</strong></p>
            <div class="code-example"><pre>CREATE TRIGGER nombre_trigger 
AFTER INSERT ON nombre_tabla
BEGIN
    -- sentencias SQL terminadas en punto y coma
    INSERT INTO logs (mensaje) VALUES ('Acción realizada');
END;</pre></div>
        `,
        challenge: "Crea un disparador llamado <code>auditoria_alumnos</code> que se ejecute <code>AFTER INSERT</code> en la tabla <code>alumnos</code>, e inserte en la tabla <code>log_auditoria</code> un registro con el mensaje <code>'Nuevo alumno registrado'</code> en la columna <code>mensaje</code>.",
        hint: "CREATE TRIGGER auditoria_alumnos AFTER INSERT ON alumnos BEGIN INSERT INTO log_auditoria (mensaje) VALUES ('Nuevo alumno registrado'); END;",
        placeholder: "CREATE TRIGGER auditoria_alumnos ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT * FROM sqlite_master WHERE type='trigger' AND name='auditoria_alumnos';");
                if (check.length === 0) return false;
                
                // Let's test it by inserting a student
                db.run("INSERT INTO alumnos (nombre, edad, correo) VALUES ('Test Trigger', 20, 'test@trigger.com');");
                const audit = db.exec("SELECT * FROM log_auditoria WHERE mensaje='Nuevo alumno registrado';");
                return audit.length > 0 && audit[0].values.length > 0;
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 23,
        title: "Índices",
        author: "Angel",
        theory: `
            <h2>Índices (INDEX)</h2>
            <p>Un <strong>Índice</strong> es una estructura de datos física que mejora la velocidad de las operaciones de búsqueda y consulta en una tabla, a costa de ralentizar ligeramente las inserciones y actualizaciones.</p>
            <p>Se crean típicamente sobre columnas que se usan con mucha frecuencia en filtros <code>WHERE</code> o uniones <code>JOIN</code>.</p>
            <div class="code-example"><pre>CREATE INDEX idx_nombre_columna 
ON nombre_tabla(columna);</pre></div>
        `,
        challenge: "Crea un índice estándar llamado <code>idx_alumnos_correo</code> en la columna <code>correo</code> de la tabla <code>alumnos</code>.",
        hint: "CREATE INDEX idx_alumnos_correo ON alumnos(correo);",
        placeholder: "CREATE INDEX ",
        validate: (db, query, result) => {
            try {
                const check = db.exec("SELECT * FROM sqlite_master WHERE type='index' AND name='idx_alumnos_correo';");
                return check.length > 0;
            } catch(e) {
                return false;
            }
        }
    },
    {
        id: 24,
        title: "UDF",
        author: "Profesorado",
        theory: `
            <h2>UDF (User Defined Functions)</h2>
            <p>Las **Funciones Definidas por el Usuario** permiten añadir lógica personalizada al motor SQL. Mientras que las funciones estándar como <code>UPPER</code> vienen integradas, una UDF la programa el desarrollador en el lenguaje del servidor (por ejemplo C, o JavaScript en SQLite móvil).</p>
            <p>Hemos registrado una función personalizada llamada <code>DUP_TEXTO(texto)</code> que duplica cualquier texto que reciba.</p>
            <div class="code-example"><pre>SELECT DUP_TEXTO('Hola'); -- Devuelve 'HolaHola'</pre></div>
        `,
        challenge: "Realiza una consulta que aplique la función personalizada UDF <code>DUP_TEXTO</code> a la columna <code>nombre</code> de la tabla <code>profesores</code>.",
        hint: "SELECT DUP_TEXTO(nombre) FROM profesores;",
        placeholder: "SELECT DUP_TEXTO(nombre) FROM ",
        validate: (db, query, result) => {
            if (!result || result.length === 0) return false;
            const val = result[0].values[0][0];
            // Santiago Ortiz -> Santiago OrtizSantiago Ortiz
            return val.includes('Santiago OrtizSantiago Ortiz');
        }
    }
];

// --- App Initialization ---
function initApp() {
    renderTopicList();
    loadTopic(currentTopicId);
}

function renderTopicList() {
    topicListEl.innerHTML = '';
    topics.forEach(topic => {
        const isCompleted = completedTopics.includes(topic.id);
        const isActive = topic.id === currentTopicId;
        
        const button = document.createElement('button');
        button.className = `topic-item ${isActive ? 'active' : ''} ${isCompleted ? 'completed' : ''}`;
        button.innerHTML = `
            <span class="topic-checkbox">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
            </span>
            <span class="topic-label">${topic.id}. ${topic.title}</span>
            <span class="topic-author-tag">${topic.author.split(' ')[0]}</span>
        `;
        
        button.addEventListener('click', () => {
            currentTopicId = topic.id;
            loadTopic(currentTopicId);
            renderTopicList();
        });
        
        topicListEl.appendChild(button);
    });
    
    updateProgressBar();
}

function updateProgressBar() {
    const total = topics.length;
    const completed = completedTopics.length;
    const percent = Math.round((completed / total) * 100);
    
    document.getElementById('progress-percent').innerText = `${percent}%`;
    document.getElementById('progress-bar-fill').style.width = `${percent}%`;
    document.getElementById('completed-count').innerText = completed;
}

function loadTopic(id) {
    const topic = topics.find(t => t.id === id);
    if (!topic) return;
    
    // Update labels
    topicNumberEl.innerText = `Tema ${topic.id}`;
    topicTitleEl.innerText = topic.title;
    topicAuthorEl.innerHTML = `<span>Presentado por: </span><strong>${topic.author}</strong>`;
    
    // Update lesson & challenge info
   lessonContentEl.innerHTML = `
    <div class="lesson-image-container">
        <img
            src="${topic.image}"
            alt="${topic.title}"
            class="lesson-image"
        >
    </div>

    ${topic.theory}
`;
    challengeDescEl.innerHTML = topic.challenge;
    challengeHintEl.innerHTML = topic.hint;
    
    // Hide hint box initially
    hintBoxEl.style.display = 'none';
    
    // Set placeholder query
    sqlEditorEl.value = topic.placeholder;
    
    // Reset output console
    consoleBodyEl.innerHTML = `
        <div class="console-welcome">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="welcome-icon">
                <polyline points="4 17 10 11 4 5"></polyline>
                <line x1="12" y1="19" x2="20" y2="19"></line>
            </svg>
            <p>Escribe tu código para el tema ${topic.id} y haz clic en "Ejecutar Consulta".</p>
        </div>
    `;
    executionTimeEl.style.display = 'none';
    
    // Hide success dialog if not yet solved
    if (completedTopics.includes(topic.id)) {
        showSuccessDialog(false); // don't re-trigger confetti, just show
    } else {
        successBannerEl.classList.add('hidden');
    }
}

// --- Query Runner ---
function runUserQuery() {
    const query = sqlEditorEl.value.trim();
    if (!query) {
        showConsoleError("El editor está vacío. Escribe una consulta SQL.");
        return;
    }
    
    const startTime = performance.now();
    let result = null;
    let isMutation = false;
    
    try {
        // Run query (determine if it returns results or modifies DB)
        const isCall = query.toLowerCase().startsWith('call ');
        
        if (isCall) {
            // Simulated stored procedure for topic 21
            if (query.toLowerCase().includes('actualizar_promedios')) {
                result = [{
                    columns: ['mensaje_procedimiento', 'filas_afectadas'],
                    values: [['Iniciando actualización de promedios de estudiantes...', 7], ['Cálculo de calificaciones completado con éxito.', 7]]
                }];
            } else {
                throw new Error("Procedimiento almacenado no encontrado: " + query);
            }
        } else {
            // Standard SQLite query
            result = db.exec(query);
            
            // Check if DB state was modified (DML/DDL)
            const upperQuery = query.toUpperCase();
            if (upperQuery.includes('INSERT') || upperQuery.includes('UPDATE') || 
                upperQuery.includes('DELETE') || upperQuery.includes('CREATE') || 
                upperQuery.includes('DROP') || upperQuery.includes('ALTER')) {
                isMutation = true;
            }
        }
        
        const endTime = performance.now();
        const duration = Math.round(endTime - startTime);
        
        // Render Output
        renderOutputTable(result, isMutation, duration);
        
        // Render schema in case tables changed
        if (isMutation) {
            renderSchema();
        }
        
        // Validate Challenge
        validateUserSolution(query, result);
        
    } catch (err) {
        showConsoleError(err.message);
    }
}

function renderOutputTable(result, isMutation, duration) {
    executionTimeEl.innerText = `${duration}ms`;
    executionTimeEl.style.display = 'block';
    
    if (isMutation && (!result || result.length === 0)) {
        consoleBodyEl.innerHTML = `
            <div class="console-success-msg">
                Consulta ejecutada con éxito.<br>
                Filas modificadas: ${db.getRowsModified()}<br>
                El esquema de la base de datos se ha actualizado.
            </div>
        `;
        return;
    }
    
    if (!result || result.length === 0) {
        consoleBodyEl.innerHTML = `
            <div class="console-success-msg">
                Consulta ejecutada correctamente, pero no se devolvieron filas.
            </div>
        `;
        return;
    }
    
    const columns = result[0].columns;
    const values = result[0].values;
    
    let tableHtml = `<table class="sql-results-table"><thead><tr>`;
    columns.forEach(col => {
        tableHtml += `<th>${col}</th>`;
    });
    tableHtml += `</tr></thead><tbody>`;
    
    values.forEach(row => {
        tableHtml += `<tr>`;
        row.forEach(cell => {
            tableHtml += `<td>${cell === null ? '<em>NULL</em>' : escapeHtml(String(cell))}</td>`;
        });
        tableHtml += `</tr>`;
    });
    tableHtml += `</tbody></table>`;
    
    consoleBodyEl.innerHTML = tableHtml;
}

function validateUserSolution(query, result) {
    const currentTopic = topics.find(t => t.id === currentTopicId);
    if (!currentTopic) return;
    
    // Create a transaction backup state so we can safely test validation if it destroys DB state
    const backupDb = new Uint8Array(db.export());
    const testDb = new SQL.Database(backupDb);
    
    // Register custom UDF in the validation copy
    testDb.create_function("DUP_TEXTO", function(text) {
        return text ? (text + text) : "";
    });

    const isCorrect = currentTopic.validate(testDb, query, result);
    testDb.close();
    
    if (isCorrect) {
        // Mark as completed
        if (!completedTopics.includes(currentTopicId)) {
            completedTopics.push(currentTopicId);
            localStorage.setItem('sql_completed_topics', JSON.stringify(completedTopics));
            renderTopicList();
            showSuccessDialog(true);
        } else {
            showSuccessDialog(false);
        }
    }
}

function showSuccessDialog(triggerConfetti) {
    successBannerEl.classList.remove('hidden');
    
    if (triggerConfetti && typeof confetti === 'function') {
        confetti({
            particleCount: 80,
            spread: 60,
            origin: { y: 0.8 },
            colors: ['#10b981', '#3b82f6', '#06b6d4']
        });
    }
}

function goToNextTopic() {
    successBannerEl.classList.add('hidden');
    if (currentTopicId < topics.length) {
        currentTopicId++;
        loadTopic(currentTopicId);
        renderTopicList();
    } else {
        alert("¡Felicitaciones! Has completado todos los temas de SQL.");
    }
}

function toggleHint() {
    if (hintBoxEl.style.display === 'none') {
        hintBoxEl.style.display = 'block';
    } else {
        hintBoxEl.style.display = 'none';
    }
}

function showConsoleError(message) {
    executionTimeEl.style.display = 'none';
    consoleBodyEl.innerHTML = `
        <div class="console-error">
            <strong>Error de SQLite:</strong><br>${escapeHtml(message)}
        </div>
    `;
}

function printConsoleSuccess(message) {
    executionTimeEl.style.display = 'none';
    consoleBodyEl.innerHTML = `
        <div class="console-success-msg">
            ${escapeHtml(message)}
        </div>
    `;
}

// --- Schema Inspector Rendering ---
function renderSchema() {
    try {
        const tablesResult = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';");
        if (tablesResult.length === 0) {
            schemaViewerEl.innerHTML = '<p class="text-muted">No hay tablas creadas en la base de datos.</p>';
            return;
        }
        
        const tableNames = tablesResult[0].values.map(v => v[0]);
        let schemaHtml = '';
        
        tableNames.forEach(tableName => {
            const infoResult = db.exec(`PRAGMA table_info(${tableName});`);
            if (infoResult.length === 0) return;
            
            const columns = infoResult[0].values;
            
            schemaHtml += `
                <div class="schema-table-card">
                    <div class="schema-table-header">
                        <span>${tableName}</span>
                        <span style="font-size:0.75rem; color:var(--text-muted);">Tabla</span>
                    </div>
                    <div class="schema-table-columns">
            `;
            
            columns.forEach(col => {
                const colName = col[1];
                const colType = col[2];
                const isPk = col[5] === 1;
                
                schemaHtml += `
                    <div class="schema-col-item">
                        <span class="col-name">${colName} ${isPk ? '<span class="col-key">PK</span>' : ''}</span>
                        <span class="col-type">${colType}</span>
                    </div>
                `;
            });
            
            schemaHtml += `
                    </div>
                </div>
            `;
        });
        
        schemaViewerEl.innerHTML = schemaHtml;
    } catch (e) {
        console.error("Error al renderizar esquema:", e);
        schemaViewerEl.innerHTML = '<p class="console-error">Error al obtener el esquema de la base de datos.</p>';
    }
}

// --- Progress Reset ---
function resetAllProgress() {
    if (confirm("¿Seguro que quieres borrar todo tu progreso y volver a empezar?")) {
        completedTopics = [];
        localStorage.removeItem('sql_completed_topics');
        currentTopicId = 1;
        initDatabase();
        initApp();
        printConsoleSuccess("Progreso restablecido correctamente.");
    }
}

// --- Helpers ---
function formatSQLText() {
    let sql = sqlEditorEl.value;
    // Basic capitalizer for common keywords
    const keywords = [
        'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set', 
        'delete', 'inner', 'left', 'right', 'join', 'on', 'group', 'by', 'having', 
        'order', 'limit', 'and', 'or', 'not', 'between', 'like', 'in', 'is', 'null', 
        'create', 'table', 'alter', 'drop', 'column', 'view', 'trigger', 'index'
    ];
    
    keywords.forEach(keyword => {
        const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
        sql = sql.replace(regex, keyword.toUpperCase());
    });
    
    sqlEditorEl.value = sql;
}

function escapeHtml(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
