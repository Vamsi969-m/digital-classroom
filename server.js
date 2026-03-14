const express=require("express");
const mongoose=require("mongoose");
const session=require("express-session");
const multer=require("multer");
const path=require("path");
const fs=require("fs");
const Note=require("./models/Note");

if(!fs.existsSync(path.join(__dirname,"uploads"))){
    fs.mkdirSync(path.join(__dirname,"uploads"));
}

const app=express();
const port=3000;

app.set("view engine","ejs");
app.set("views", path.join(__dirname, "views"));

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use(express.urlencoded({extended:true}));

app.use(session({
    secret: "digitalClassRoom",
    resave:false,
    saveUninitialized:false
}));

mongoose.connect("mongodb://localhost:27017/digital-classRoom")
    .then(()=>console.log("MongoDB Connected ✅"))
    .catch((err)=>console.log(err));

const userSchema=new mongoose.Schema({
    name:{
        type:String,
        required:true
    },
    email:{
        type:String,
        required:true
    },
    rollno:{
        type:String,
    },
    password:{
        type:String,
        required:true
    },
    role:{
        type:String,
        required:true
    }
});

const User=mongoose.model("User",userSchema);

const storage=multer.diskStorage({
    destination: function(req,file,cb){
        cb(null,"uploads/");
    },
    filename:function(req,file,cb){
        cb(null,Date.now()+" "+file.originalname);
    }
})

const upload=multer({storage:storage});

app.get("/upload-note",(req,res)=>{
    if(!req.session.user || req.session.user.role!="faculty"){
        return res.send("Access Denied");
    }
    res.render("uploadNote");
});

app.post("/upload-note",upload.single("file"),async(req,res)=>{
    try{
        if(!req.session.user || req.session.user.role!=="faculty"){
            return res.send("Access Denied");
        }
        const {subject, title, unit, type, description} = req.body;
        await Note.create({
            subject,
            title,
            description,
            unit,
            type,
            file:req.file.filename,
            uploadedBy:req.session.user._id
        });
        res.redirect("/faculty-dashboard");
    }catch(err){
        console.log(err);
        res.send("Upload Failed");
    }
});

app.get("/all-notes",async (req,res)=>{
    if(!req.session.user || req.session.user.role!=="faculty"){
        return res.redirect("/login");
    }
    const notes=await Note.find({}).populate('uploadedBy', 'name');
    res.render("all-notes",{notes});
});

app.post("/delete-note/:id",async (req,res)=>{
    try{
        if(!req.session.user || req.session.user.role!=="faculty"){
            return res.redirect("/login");
        }
        const note=await Note.findOne({
            _id:req.params.id,
            uploadedBy:req.session.user._id
        });
        if(!note){
            return res.send("Note Not Found");
        }
        // Remove file from uploads folder (if exists)
        try{
            const filePath = path.join(__dirname, 'uploads', note.file || '');
            if(filePath && fs.existsSync(filePath)){
                fs.unlinkSync(filePath);
            }
        }catch(ferr){
            console.log('Failed to remove file:', ferr);
        }

        // Remove document from database
        await Note.findByIdAndDelete(req.params.id);
        res.redirect("/faculty-dashboard");
    }
    catch(err){
        console.log(err);
        res.send("Delete Failed");
    }
})

app.get("/add-test-user",async (req,res)=>{
    await User.create({
        name:"raghu",
        email:"raghu@gmail.com",
        rollno:"23A31A1247",
        password:"pass123",
        role:"student"
    });
    res.send("Test User Added ✅");
});

app.get("/register",(req,res)=>{
    res.render("register");
})

app.post("/register",async(req,res)=>{
    const{name,email,rollno,password,role}=req.body;
    await User.create({
        name,
        email,
        password,
        role
    });
    res.redirect("/login");
});

app.get("/login",(req,res)=>{
    res.render("login");
});

app.post("/login",async(req,res)=>{
    const {email,password}=req.body;
    const user=await User.findOne({email,password});
    if(!user){
        return res.send("Invalid Credentials");
    }
    req.session.user={
        _id:user._id,
        name:user.name,
        role:user.role
    };
    if(user.role=="faculty"){
        res.redirect("/faculty-dashboard");
    }else{
        res.redirect("/student-dashboard");
    }
});

app.get("/faculty-dashboard",async (req,res)=>{
    if(!req.session.user || req.session.user.role!=="faculty"){
        return res.redirect("/login");
    }
    // Read filter/sort query params from URL (sent by client-side applyFilters)
    const { subject, type, unit, sort, order, search } = req.query;

    // Build Mongo query - show all notes for faculty
    const query = {};
    if (subject && subject !== 'all') query.subject = subject;
    if (type && type !== 'all') query.type = type;
    if (unit && unit !== 'all') query.unit = unit;
    
    // Add search functionality - search in title and subject
    if (search && search.trim()) {
        query.$or = [
            { title: { $regex: search, $options: 'i' } },
            { subject: { $regex: search, $options: 'i' } },
            { unit: { $regex: search, $options: 'i' } }
        ];
    }

    // Determine sort field
    let sortField = 'createdAt';
    if (sort === 'subject') sortField = 'subject';
    else if (sort === 'title') sortField = 'title';

    const sortOrder = order === 'asc' ? 1 : -1;

    const notes = await Note.find(query).sort({ [sortField]: sortOrder }).populate('uploadedBy', 'name');

    res.render('index', {
        notes,
        currentSubject: subject || 'all',
        currentType: type || 'all',
        currentSort: sort || 'date',
        currentOrder: order || 'desc',
        currentUnit: unit || 'all',
        currentSearch: search || ''
    });
});

app.get("/student-dashboard",async (req,res)=>{
    if(!req.session.user || req.session.user.role!=="student")return res.redirect("/login");
    const { subject, type, unit, sort, order, search } = req.query;

    // Build Mongo query - show all notes for students
    const query = {};
    if (subject && subject !== 'all') query.subject = subject;
    if (type && type !== 'all') query.type = type;
    if (unit && unit !== 'all') query.unit = unit;
    
    // Add search functionality - search in title and subject
    if (search && search.trim()) {
        query.$or = [
            { title: { $regex: search, $options: 'i' } },
            { subject: { $regex: search, $options: 'i' } },
            { unit: { $regex: search, $options: 'i' } }
        ];
    }

    // Determine sort field
    let sortField = 'createdAt';
    if (sort === 'subject') sortField = 'subject';
    else if (sort === 'title') sortField = 'title';

    const sortOrder = order === 'asc' ? 1 : -1;

    const notes = await Note.find(query).sort({ [sortField]: sortOrder }).populate('uploadedBy', 'name');

    res.render('index-student', {
        notes,
        currentSubject: subject || 'all',
        currentType: type || 'all',
        currentSort: sort || 'date',
        currentOrder: order || 'desc',
        currentUnit: unit || 'all',
        currentSearch: search || ''
    });
})

app.get("/",(req,res)=>{
    res.send("Digital Classroom Server Running ✅");
});

app.listen(port,()=>{
    console.log(`Server started on http://localhost:${port}`);
});
